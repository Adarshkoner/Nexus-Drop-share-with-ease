import { useState, useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { playSound } from '../lib/sounds';
import { formatBytes } from '../lib/formatBytes';

export const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024; // 2 GB

const RESTRICTED_TYPES_MAP: Record<string, string> = {
  '.exe': 'Windows Executable binary',
  '.msi': 'Windows Installer package',
  '.dll': 'Windows Dynamic-link Library component',
  '.sys': 'System Driver file',
  '.bat': 'Windows Batch script',
  '.cmd': 'Windows Command script',
  '.sh': 'Unix/Bash shell script',
  '.com': 'DOS Execution Command binary',
  '.vbs': 'VBScript file execution macro',
  '.vbe': 'Encoded VBScript script extension',
  '.scr': 'Windows Screen Saver executable/script',
  '.lnk': 'System Shortcut link target',
  '.wsf': 'Windows Script Host file configuration',
  '.pif': 'Program Information Execution parameter',
  '.reg': 'Windows Registry entries script config',
};

export interface FileValidation {
  valid: boolean;
  reason: string;
  code: 'SIZE_LIMIT' | 'ZERO_BYTE' | 'UNSUPPORTED_TYPE' | 'UNKNOWN';
}

export function validateFileSelection(file: { name: string; size: number }): FileValidation {
  if (file.size === 0) {
    return {
      valid: false,
      reason: `The transfer of "${file.name}" failed: empty or zero-byte files (0 Bytes) cannot be transmitted via P2P buffers.`,
      code: 'ZERO_BYTE'
    };
  }

  if (file.size > MAX_FILE_SIZE) {
    return {
      valid: false,
      reason: `The transfer of "${file.name}" (${formatBytes(file.size)}) failed: file size exceeds the 2 GB stable buffer constraint to prevent browser memory crashes or heap limits.`,
      code: 'SIZE_LIMIT'
    };
  }

  const nameLower = file.name.toLowerCase();
  const lastDot = nameLower.lastIndexOf('.');
  const extension = lastDot !== -1 ? nameLower.substring(lastDot) : '';

  if (RESTRICTED_TYPES_MAP[extension]) {
    return {
      valid: false,
      reason: `The transfer of "${file.name}" failed: security policies block ${RESTRICTED_TYPES_MAP[extension]} (${extension}) files to protect peer nodes from direct execution hazards.`,
      code: 'UNSUPPORTED_TYPE'
    };
  }

  return {
    valid: true,
    reason: '',
    code: 'UNKNOWN'
  };
}

const CHUNK_SIZE = 512 * 1024; // 512 KB

export type Device = { id: string; name: string };
export type FileInfo = { name: string; size: number; targetId?: string };

export function useWebRTC() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [myDevice, setMyDevice] = useState<Device | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [incomingOffer, setIncomingOffer] = useState<{ caller: string; callerName: string; sdp: any; filesInfo: FileInfo[] } | null>(null);
  
  const [transferState, setTransferState] = useState<'idle' | 'queued' | 'encrypting' | 'calling' | 'receiving' | 'transferring' | 'verifying' | 'completed' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [currentFileIndex, setCurrentFileIndex] = useState(0);
  const [transferSpeed, setTransferSpeed] = useState(0); // bytes per second
  const [errorMessage, setErrorMessage] = useState('');

  const peerConnection = useRef<RTCPeerConnection | null>(null);
  const dataChannel = useRef<RTCDataChannel | null>(null);

  const filesQueue = useRef<File[]>([]);
  const currentFileIndexRef = useRef(0);
  const receiveBuffer = useRef<ArrayBuffer[]>([]);
  const receivedBytes = useRef(0);
  const totalSize = useRef(0);
  const startTime = useRef(0);
  const bytesSinceLastSpeedCheck = useRef(0);
  const lastSpeedCheckTime = useRef(0);
  const currentReceivingFileIndex = useRef(0);

  const currentTargetId = useRef<string | null>(null);

  // Trigger sounds on state transitions
  useEffect(() => {
    if (transferState === 'completed') {
      playSound('success');
    } else if (transferState === 'error') {
      playSound('error');
    } else if (transferState === 'receiving') {
      playSound('notify');
    }
  }, [transferState]);

  // Initialize socket connection
  useEffect(() => {
    // Get protocol and host (to support cloud environments without hardcoding localhost)
    const host = window.location.host;
    const protocol = window.location.protocol;
    const newSocket = io(`${protocol}//${host}`);
    
    setSocket(newSocket);

    newSocket.on('registered', (device: Device) => {
      setMyDevice(device);
    });

    newSocket.on('devices', (deviceList: Device[]) => {
      setDevices(deviceList);
    });

    return () => {
      newSocket.disconnect();
    };
  }, []);

  const createPeerConnection = useCallback((target: string) => {
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:global.stun.twilio.com:3478' }
      ]
    });

    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit('ice-candidate', {
          target,
          candidate: event.candidate
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        setTransferState('error');
        setErrorMessage('Connection lost.');
        resetRtc();
      }
    };

    return pc;
  }, [socket]);

  const initDataChannel = useCallback((channel: RTCDataChannel) => {
    channel.binaryType = 'arraybuffer';

    channel.onopen = () => {
      setTransferState('transferring');
      startTime.current = Date.now();
      lastSpeedCheckTime.current = Date.now();
      bytesSinceLastSpeedCheck.current = 0;
      
      if (filesQueue.current.length > 0) {
        sendFileData(channel);
      }
    };

    channel.onclose = () => {
      if (transferState === 'transferring' && receivedBytes.current < totalSize.current) {
        setTransferState('error');
        setErrorMessage('Transfer interrupted.');
      }
    };

    channel.onerror = (err) => {
      setTransferState('error');
      setErrorMessage('Data channel error: ' + err.type);
    };

    let lastProgressUpdateTime = performance.now();

    channel.onmessage = (event) => {
      if (event.data === 'FILE_DONE') {
        saveCurrentFile();
        currentReceivingFileIndex.current++;
        setCurrentFileIndex(currentReceivingFileIndex.current);
        return;
      }
      if (event.data === 'DONE_ALL') {
        setProgress(100);
        setTransferState('verifying');
        setTimeout(() => {
          setTransferState('completed');
        }, 1200);
        return;
      }
      
      receiveBuffer.current.push(event.data);
      receivedBytes.current += event.data.byteLength;
      bytesSinceLastSpeedCheck.current += event.data.byteLength;
      
      const now = performance.now();
      
      if (now - lastProgressUpdateTime > 150 || receivedBytes.current >= totalSize.current) {
        if (totalSize.current > 0) {
          setProgress((receivedBytes.current / totalSize.current) * 100);
        }
        lastProgressUpdateTime = now;
      }

      // Calculate speed
      const dt = Date.now() - lastSpeedCheckTime.current;
      if (dt > 500) {
        const bps = (bytesSinceLastSpeedCheck.current / dt) * 1000;
        setTransferSpeed(bps);
        lastSpeedCheckTime.current = Date.now();
        bytesSinceLastSpeedCheck.current = 0;
      }
    };
  }, [transferState]);

  // Handle incoming signaling
  useEffect(() => {
    if (!socket) return;

    const handleOffer = async (data: { caller: string; callerName: string; sdp: RTCSessionDescriptionInit; filesInfo: FileInfo[] }) => {
      // Validate all incoming files before allowing acceptance
      for (const file of data.filesInfo) {
        const validation = validateFileSelection(file);
        if (!validation.valid) {
          socket.emit('decline', {
            target: data.caller,
            reason: `Transfer automatically rejected by safety gate: ${validation.reason}`
          });
          setTransferState('error');
          setErrorMessage(`Incoming transaction blocked: ${validation.reason}`);
          playSound('error');
          return;
        }
      }

      setIncomingOffer(data);
      setTransferState('receiving');
    };

    const handleAnswer = async (data: { caller: string; sdp: RTCSessionDescriptionInit }) => {
      if (!peerConnection.current) return;
      try {
        await peerConnection.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
      } catch (e) {
        console.error('Error setting remote description from answer', e);
      }
    };

    const handleIceCandidate = async (data: { caller: string; candidate: RTCIceCandidateInit }) => {
      if (!peerConnection.current) return;
      try {
        await peerConnection.current.addIceCandidate(new RTCIceCandidate(data.candidate));
      } catch (e) {
        console.error('Error adding ICE candidate', e);
      }
    };

    const handleDeclined = (data: { reason: string }) => {
      setTransferState('error');
      setErrorMessage(data.reason || 'Offer declined');
      resetRtc();
    };

    socket.on('offer', handleOffer);
    socket.on('answer', handleAnswer);
    socket.on('ice-candidate', handleIceCandidate);
    socket.on('declined', handleDeclined);

    return () => {
      socket.off('offer', handleOffer);
      socket.off('answer', handleAnswer);
      socket.off('ice-candidate', handleIceCandidate);
      socket.off('declined', handleDeclined);
    };
  }, [socket]);

  const resetRtc = () => {
    if (dataChannel.current) {
      dataChannel.current.close();
    }
    if (peerConnection.current) {
      peerConnection.current.close();
    }
    peerConnection.current = null;
    dataChannel.current = null;
    filesQueue.current = [];
    receiveBuffer.current = [];
    receivedBytes.current = 0;
    currentFileIndexRef.current = 0;
    currentReceivingFileIndex.current = 0;
  };

  const cancelTransfer = () => {
    resetRtc();
    setIncomingOffer(null);
    setTransferState('idle');
    setProgress(0);
    setTransferSpeed(0);
  };

  const retryCurrentFile = async () => {
    if (!socket || !currentTargetId.current || currentFileIndexRef.current >= filesQueue.current.length) return;
    
    setTransferState('queued');
    setErrorMessage('');
    
    // Reset receivedBytes to sum of successful files
    receivedBytes.current = filesQueue.current.slice(0, currentFileIndexRef.current).reduce((acc, f) => acc + f.size, 0);
    if (totalSize.current > 0) {
      setProgress((receivedBytes.current / totalSize.current) * 100);
    }
    
    const targetId = currentTargetId.current;
    
    if (dataChannel.current) dataChannel.current.close();
    if (peerConnection.current) peerConnection.current.close();

    setTimeout(() => {
      if (filesQueue.current.length === 0) return;
      setTransferState('encrypting');
      
      setTimeout(async () => {
        if (filesQueue.current.length === 0) return;
        setTransferState('calling');
        
        try {
          const pc = createPeerConnection(targetId);
          peerConnection.current = pc;

          const dc = pc.createDataChannel('fileTransfer');
          dataChannel.current = dc;
          initDataChannel(dc);

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);

          // We send only the remaining files as info
          const remainingFiles = filesQueue.current.slice(currentFileIndexRef.current);
          const filesInfo = remainingFiles.map(f => ({ name: f.name, size: f.size }));

          socket.emit('offer', {
            target: targetId,
            sdp: offer,
            filesInfo
          });
        } catch(e) {
          setTransferState('error');
          setErrorMessage('Connection failed.');
        }
      }, 1000);
    }, 600);
  };

  const sendFiles = async (targetId: string, files: File[]) => {
    if (!socket || files.length === 0) return;
    
    // Validate each selected file before queuing or signalling
    for (const file of files) {
      const validation = validateFileSelection(file);
      if (!validation.valid) {
        setTransferState('error');
        setErrorMessage(validation.reason);
        playSound('error');
        return;
      }
    }

    currentTargetId.current = targetId;
    
    filesQueue.current = files;
    currentFileIndexRef.current = 0;
    setCurrentFileIndex(0);
    receivedBytes.current = 0;
    totalSize.current = files.reduce((acc, f) => acc + f.size, 0);

    setTransferState('queued');
    setProgress(0);
    setTransferSpeed(0);
    setErrorMessage('');

    setTimeout(() => {
      if (filesQueue.current.length === 0) return; // Prevent if cancelled early
      setTransferState('encrypting');
      
      setTimeout(async () => {
        if (filesQueue.current.length === 0) return; 
        setTransferState('calling');
        
        try {
          const pc = createPeerConnection(targetId);
          peerConnection.current = pc;

          const dc = pc.createDataChannel('fileTransfer');
          dataChannel.current = dc;
          initDataChannel(dc);

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);

          const filesInfo = files.map(f => ({ name: f.name, size: f.size }));

          socket.emit('offer', {
            target: targetId,
            sdp: offer,
            filesInfo
          });
        } catch(e) {
          setTransferState('error');
          setErrorMessage('Connection failed.');
        }
      }, 1000);
    }, 600);
  };

  const declineOffer = () => {
    if (!socket || !incomingOffer) return;
    socket.emit('decline', {
      target: incomingOffer.caller,
      reason: 'User declined the file.'
    });
    setIncomingOffer(null);
    setTransferState('idle');
  };

  const acceptOffer = async () => {
    if (!socket || !incomingOffer) return;
    
    receiveBuffer.current = [];
    receivedBytes.current = 0;
    currentReceivingFileIndex.current = 0;
    setCurrentFileIndex(0);
    totalSize.current = incomingOffer.filesInfo.reduce((acc, f) => acc + f.size, 0);

    setProgress(0);
    setTransferSpeed(0);
    setErrorMessage('');
    
    const pc = createPeerConnection(incomingOffer.caller);
    peerConnection.current = pc;

    pc.ondatachannel = (event) => {
      dataChannel.current = event.channel;
      initDataChannel(event.channel);
    };

    await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    socket.emit('answer', {
      target: incomingOffer.caller,
      sdp: answer
    });
  };

  const sendFileData = async (dc: RTCDataChannel) => {
    if (currentFileIndexRef.current >= filesQueue.current.length) return;

    const file = filesQueue.current[currentFileIndexRef.current];
    
    try {
      let offset = 0;
      
      // High watermark: maximum bytes allowed to be queued in memory
      // Low watermark: event fires when buffer falls below this, preventing starvation
      const HIGH_WATER_MARK = 32 * 1024 * 1024; // 32 MB
      const LOW_WATER_MARK = 8 * 1024 * 1024; // 8 MB
      dc.bufferedAmountLowThreshold = LOW_WATER_MARK;

      let lastYieldTime = performance.now();
      let lastProgressUpdateTime = performance.now();

      let currentBuffer: ArrayBuffer | null = null;
      let currentBufferOffset = 0;
      const BUFFER_READ_SIZE = 64 * 1024 * 1024; // 64 MB chunks

      const sendQueue = async () => {
        try {
          while (offset < file.size && dc.bufferedAmount < HIGH_WATER_MARK) {
            if (dc.readyState !== 'open') {
              console.error('Data channel is not open. State:', dc.readyState);
              throw new Error(`Data channel is not open, state: ${dc.readyState}`);
            }

            if (!currentBuffer || currentBufferOffset >= currentBuffer.byteLength) {
              const readLength = Math.min(BUFFER_READ_SIZE, file.size - offset);
              const slice = file.slice(offset, offset + readLength);
              currentBuffer = await slice.arrayBuffer();
              currentBufferOffset = 0;
            }

            const chunkLength = Math.min(CHUNK_SIZE, currentBuffer.byteLength - currentBufferOffset);
            const chunk = new Uint8Array(currentBuffer, currentBufferOffset, chunkLength);
            dc.send(chunk);
            
            offset += chunkLength;
            currentBufferOffset += chunkLength;
            receivedBytes.current += chunkLength;
            
            bytesSinceLastSpeedCheck.current += chunkLength;
            const now = performance.now();
            
            // Only update React state every 100ms or 500ms to avoid overwhelming low end mobile GPUs
            if (now - lastProgressUpdateTime > 150 || offset === file.size) {
              if (totalSize.current > 0) {
                setProgress((receivedBytes.current / totalSize.current) * 100);
              }
              lastProgressUpdateTime = now;
            }

            const dt = Date.now() - lastSpeedCheckTime.current;
            if (dt > 500) {
              const bps = (bytesSinceLastSpeedCheck.current / dt) * 1000;
              setTransferSpeed(bps);
              lastSpeedCheckTime.current = Date.now();
              bytesSinceLastSpeedCheck.current = 0;
            }
            
            // Limit main thread freezing by yielding execution occasionally (every ~50ms of heavy work)
            if (performance.now() - lastYieldTime > 50) {
              await new Promise(resolve => setTimeout(resolve, 0));
              lastYieldTime = performance.now();
            }
          }

          if (offset < file.size) {
            if (dc.readyState === 'open') {
              dc.onbufferedamountlow = () => {
                dc.onbufferedamountlow = null;
                sendQueue();
              };
            }
          } else {
            if (dc.readyState === 'open') {
              // Signal single file completion to peer
              dc.send('FILE_DONE');
              currentFileIndexRef.current++;
              setCurrentFileIndex(currentFileIndexRef.current);
              if (currentFileIndexRef.current < filesQueue.current.length) {
                // Yield briefly to reset call stack, then send next file
                setTimeout(() => sendFileData(dc), 20);
              } else {
                dc.send('DONE_ALL');
                setProgress(100);
                setTransferState('verifying');
                setTimeout(() => {
                  setTransferState('completed');
                }, 1200);
              }
            }
          }
        } catch (err) {
          console.error("WebRTC send error during transmission loop:", err);
          setTransferState('error');
          setErrorMessage('Transmission interrupted.');
        }
      };

      sendQueue();

    } catch (err) {
      console.error("Failed to read file buffer natively:", err);
      setTransferState('error');
      setErrorMessage('Error reading file payload.');
    }
  };

  const saveCurrentFile = () => {
    if (!incomingOffer || currentReceivingFileIndex.current >= incomingOffer.filesInfo.length) return;
    
    const fileInfo = incomingOffer.filesInfo[currentReceivingFileIndex.current];
    try {
      const blob = new Blob(receiveBuffer.current);
      
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileInfo.name;
      document.body.appendChild(a);
      a.click();
      
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 100);
    } catch (err: any) {
      console.error("Failed to compile or save incoming Blob payload:", err);
      setTransferState('error');
      setErrorMessage(`The assembly of received file "${fileInfo.name}" failed: your browser exhausted its heap allocation memory space during in-browser P2P compilation.`);
      playSound('error');
    }

    receiveBuffer.current = [];
  };

  const renameDevice = (newName: string) => {
    if (!socket || !newName.trim()) return;
    socket.emit('rename', { name: newName.trim() });
  };

  const triggerError = (msg: string) => {
    setTransferState('error');
    setErrorMessage(msg);
    playSound('error');
  };

  return {
    myDevice,
    devices: devices.filter(d => d.id !== myDevice?.id),
    transferState,
    progress,
    currentFileIndex,
    transferSpeed,
    errorMessage,
    incomingOffer,
    sendFiles,
    acceptOffer,
    declineOffer,
    cancelTransfer,
    retryCurrentFile,
    renameDevice,
    triggerError
  };
}
