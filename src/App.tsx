/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Download, MonitorSmartphone, Send, X, File as FileIcon, Activity, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useWebRTC, validateFileSelection } from './hooks/useWebRTC';
import { formatBytes } from './lib/formatBytes';
import { cn } from './lib/utils';
import { FileTypeIcon } from './components/FileTypeIcon';

export default function App() {
  const {
    myDevice,
    devices,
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
  } = useWebRTC();

  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  
  // Custom multi-device drag constraints
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [showDeviceSelector, setShowDeviceSelector] = useState(false);
  const [showNoDevicesModal, setShowNoDevicesModal] = useState(false);
  const dragCounter = useRef(0);
  
  const [isEditingName, setIsEditingName] = useState(false);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (myDevice && !newName && !isEditingName) {
      setNewName(myDevice.name);
    }
  }, [myDevice, newName, isEditingName]);

  const handleNameSubmit = () => {
    if (newName.trim() && myDevice && newName.trim() !== myDevice.name) {
      renameDevice(newName);
    }
    setIsEditingName(false);
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleNameSubmit();
    } else if (e.key === 'Escape') {
      setIsEditingName(false);
      setNewName(myDevice?.name || '');
    }
  };

  const handleFilesSelected = (files: File[]) => {
    if (files.length === 0) return;

    for (const file of files) {
      const validation = validateFileSelection(file);
      if (!validation.valid) {
        triggerError(validation.reason);
        setSelectedFiles([]);
        setPendingFiles([]);
        return;
      }
    }
    
    // Check if we have an active device pre-selected
    if (selectedDevice) {
      setSelectedFiles(files);
      sendFiles(selectedDevice, files);
    } else {
      // If there are devices online
      if (devices.length === 1) {
        const autoDevice = devices[0].id;
        setSelectedDevice(autoDevice);
        setSelectedFiles(files);
        sendFiles(autoDevice, files);
      } else if (devices.length > 1) {
        setSelectedFiles(files);
        setPendingFiles(files);
        setShowDeviceSelector(true);
      } else {
        setSelectedFiles(files);
        setPendingFiles(files);
        setShowNoDevicesModal(true);
      }
    }
  };

  useEffect(() => {
    const handleWindowDragEnter = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current++;
      if (e.dataTransfer && e.dataTransfer.types.includes('Files')) {
        setDragActive(true);
      }
    };

    const handleWindowDragOver = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };

    const handleWindowDragLeave = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current--;
      if (dragCounter.current === 0) {
        setDragActive(false);
      }
    };

    const handleWindowDrop = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      dragCounter.current = 0;

      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const filesArr = Array.from(e.dataTransfer.files) as File[];
        handleFilesSelected(filesArr);
      }
    };

    window.addEventListener('dragenter', handleWindowDragEnter);
    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('dragleave', handleWindowDragLeave);
    window.addEventListener('drop', handleWindowDrop);

    return () => {
      window.removeEventListener('dragenter', handleWindowDragEnter);
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('dragleave', handleWindowDragLeave);
      window.removeEventListener('drop', handleWindowDrop);
    };
  }, [selectedDevice, devices]);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files.length > 0) {
      const filesArr = Array.from(e.target.files) as File[];
      handleFilesSelected(filesArr);
    }
  };

  const formatETA = (seconds: number) => {
    if (!isFinite(seconds) || seconds < 0 || isNaN(seconds) || seconds === Infinity) return 'Calculating ETA...';
    if (seconds < 1) return '< 1s left';
    if (seconds < 60) return `${Math.ceil(seconds)}s left`;
    const mins = Math.floor(seconds / 60);
    const secs = Math.ceil(seconds % 60);
    return `${mins}m ${secs}s left`;
  };

  const currentTotalSize = incomingOffer 
    ? incomingOffer.filesInfo.reduce((acc, f) => acc + f.size, 0)
    : selectedFiles.reduce((acc, f) => acc + f.size, 0);
  
  const transferredBytes = Math.min(currentTotalSize * (progress / 100), currentTotalSize);
  const remainingBytes = currentTotalSize - transferredBytes;
  const etaSeconds = transferSpeed > 0 ? remainingBytes / transferSpeed : 0;

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-4 relative">
      
      {/* Dynamic Liquid Colour Field */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0 hidden md:block">
        {/* Blob 1: Pink/Rose Magenta */}
        <div 
          className="absolute -top-[10%] -left-[10%] w-[60vw] h-[60vw] rounded-full bg-rose-600/15 blur-[130px]"
          style={{ animation: 'liquid-drift-1 22s ease-in-out infinite' }}
        />
        {/* Blob 2: Cyan/Blue */}
        <div 
          className="absolute top-[20%] -right-[10%] w-[50vw] h-[50vw] rounded-full bg-cyan-700/20 blur-[120px]"
          style={{ animation: 'liquid-drift-2 28s ease-in-out infinite' }}
        />
        {/* Blob 3: Amber/Orange */}
        <div 
          className="absolute -bottom-[10%] left-[15%] w-[55vw] h-[55vw] rounded-full bg-amber-500/10 blur-[140px]"
          style={{ animation: 'liquid-drift-3 25s ease-in-out infinite' }}
        />
        {/* Blob 4: Purple/Violet */}
        <div 
          className="absolute top-[35%] left-[30%] w-[45vw] h-[45vw] rounded-full bg-violet-600/15 blur-[130px]"
          style={{ animation: 'liquid-drift-1 19s ease-in-out infinite alternate-reverse' }}
        />
      </div>

      <header className="absolute top-8 w-full max-w-4xl px-8 flex justify-between items-center text-zinc-400 z-20">
        <h1 className="text-2xl tracking-widest font-extrabold rainbow-text uppercase">Nexus Drop</h1>
        {myDevice && (
          <div className="flex items-center gap-2 bg-white/[0.03] backdrop-blur-md px-4 py-2 rounded-full border border-white/10 shadow-sm">
            <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
            {isEditingName ? (
              <input
                autoFocus
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onBlur={handleNameSubmit}
                onKeyDown={handleNameKeyDown}
                className="bg-transparent border-none outline-none font-mono text-sm text-cyan-400 w-32"
                maxLength={30}
              />
            ) : (
              <span 
                className="font-mono text-sm cursor-pointer hover:text-cyan-400 transition-colors"
                onClick={() => setIsEditingName(true)}
                title="Click to rename"
              >
                {myDevice.name}
              </span>
            )}
          </div>
        )}
      </header>
 
      <main className="w-full max-w-4xl relative z-10 flex flex-col items-center mt-16">
        
        {/* Main Interface */}
        <AnimatePresence mode="wait">
          {transferState === 'idle' || transferState === 'error' || transferState === 'completed' ? (
            <motion.div 
              key="selection"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full"
            >
              {transferState === 'error' && (
                <div className="mb-6 liquid-frost rounded-2xl p-4 border-red-500/30 bg-red-950/10 flex flex-col gap-3 text-red-400 w-full">
                  <div className="flex items-center gap-3">
                    <AlertCircle className="w-5 h-5 flex-shrink-0" />
                    <p>{errorMessage}</p>
                  </div>
                  {/* Show Retry Button if sending and a file failed */}
                  {selectedFiles.length > 0 && currentFileIndex < selectedFiles.length && !incomingOffer && (
                    <button 
                      onClick={retryCurrentFile}
                      className="px-4 py-2 mt-1 bg-red-500/20 hover:bg-red-500/30 border border-red-500/50 text-red-300 rounded-lg text-sm font-medium transition-colors w-fit shadow-[0_0_10px_rgba(239,68,68,0.2)] flex items-center gap-2"
                    >
                      <span>Retry Failed File:</span>
                      <FileTypeIcon filename={selectedFiles[currentFileIndex]?.name} className="w-4 h-4 shrink-0" />
                      <span className="truncate max-w-[200px]">{selectedFiles[currentFileIndex]?.name}</span>
                    </button>
                  )}
                </div>
              )}

              {transferState === 'completed' && (
                <div className="mb-6 liquid-frost rounded-2xl p-4 border-green-500/30 bg-green-950/10 flex items-center gap-3 text-green-400">
                  <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                  <p>Transfer completed successfully!</p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full">
                {/* Devices List */}
                <div className="flex flex-col gap-4">
                  <h2 className="text-lg text-cyan-50/70 font-medium">Nearby Nodes</h2>
                  {devices.length === 0 ? (
                    <div className="liquid-frost rounded-3xl p-8 flex flex-col items-center justify-center text-center text-zinc-500 h-64 border-dashed border-white/10">
                      <Activity className="w-8 h-8 mb-4 opacity-50 text-cyan-400" />
                      <p>Searching for nearby devices...</p>
                      <p className="text-xs mt-2 opacity-50">Open this app on another device to connect.</p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {devices.map((device) => (
                        <motion.button
                          key={device.id}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => setSelectedDevice(device.id)}
                          className={cn(
                            "liquid-frost rounded-2xl p-5 flex items-center justify-between group transition-all duration-300",
                            selectedDevice === device.id 
                              ? "rainbow-border bg-white/[0.04] shadow-[0_8px_32px_0_rgba(0,0,0,0.5)]" 
                              : "hover:bg-white/5 hover:border-white/20"
                          )}
                        >
                          <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-full bg-white/[0.03] flex items-center justify-center border border-white/10 shrink-0">
                              <MonitorSmartphone className="w-5 h-5 text-cyan-400 group-hover:text-cyan-300" />
                            </div>
                            <span className="font-mono text-zinc-200">{device.name}</span>
                          </div>
                          {selectedDevice === device.id && (
                            <div className="w-3 h-3 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee] animate-pulse" />
                          )}
                        </motion.button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Drop Zone */}
                <div className="flex flex-col gap-4">
                  <h2 className="text-lg text-cyan-50/70 font-medium">Transfer Link</h2>
                  <motion.div 
                    whileHover={{ scale: devices.length > 0 ? 1.02 : 1 }}
                    whileTap={{ scale: devices.length > 0 ? 0.98 : 1 }}
                    animate={{
                      boxShadow: dragActive 
                        ? '0 0 35px rgba(239, 68, 68, 0.15)' 
                        : selectedDevice 
                          ? '0 0 25px rgba(34, 211, 238, 0.15)' 
                          : '0 8px 32px 0 rgba(0,0,0,0.35)',
                      borderColor: dragActive
                        ? 'rgba(34, 211, 238, 1)'
                        : 'rgba(255, 255, 255, 0.1)'
                    }}
                    onDragEnter={handleDrag}
                    onDragLeave={handleDrag}
                    onDragOver={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => {
                      if (fileInputRef.current) fileInputRef.current.click();
                    }}
                    className={cn(
                      "liquid-frost rounded-3xl p-8 h-64 flex flex-col items-center justify-center text-center transition-all duration-500 group relative overflow-hidden cursor-pointer",
                      dragActive ? "rainbow-border bg-white/[0.08]" : "hover:bg-white/[0.02] rainbow-border"
                    )}
                  >
                    <input 
                      type="file" 
                      multiple
                      ref={fileInputRef} 
                      className="hidden" 
                      onChange={handleChange}
                    />
                    
                    {/* Hover effect gradient */}
                    <div className="absolute inset-0 bg-gradient-to-t from-cyan-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

                    <div className={cn(
                      "w-16 h-16 rounded-2xl flex items-center justify-center mb-6 transition-all duration-500",
                      dragActive ? "bg-cyan-500 text-zinc-950 scale-110 shadow-[0_0_20px_#22d3ee]" : 
                      devices.length > 0 ? "bg-cyan-500/20 text-cyan-400 border border-cyan-400/50 shadow-[0_0_15px_rgba(34,211,238,0.2)] group-hover:bg-cyan-500/30 group-hover:scale-110" :
                      "bg-zinc-900/50 text-zinc-500 border border-white/5"
                    )}>
                      <Send className={cn("w-7 h-7 transition-all", dragActive || devices.length > 0 ? "translate-x-0.5 -translate-y-0.5" : "opacity-50")} />
                    </div>
                    
                    {selectedDevice ? (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="flex flex-col items-center"
                      >
                        <div className="bg-cyan-500/10 border border-cyan-400/20 px-3 py-1.5 rounded-full mb-3 flex items-center gap-2 shadow-sm">
                          <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_5px_#22d3ee]" />
                          <span className="text-xs text-cyan-400 font-mono tracking-wider uppercase">
                            Target Locked: {devices.find(d => d.id === selectedDevice)?.name}
                          </span>
                        </div>
                        <p className="text-lg font-medium text-white mb-1">
                          Ready for Transmission
                        </p>
                        <p className="text-sm text-zinc-400 font-mono text-xs">
                          Click or drag files anywhere to transmit
                        </p>
                      </motion.div>
                    ) : devices.length > 0 ? (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="flex flex-col items-center"
                      >
                        <div className="bg-amber-500/10 border border-amber-400/20 px-3 py-1.5 rounded-full mb-3 flex items-center gap-2 shadow-sm animate-pulse">
                          <span className="text-xs text-amber-400 font-mono tracking-wider uppercase">
                            No Target Selected
                          </span>
                        </div>
                        <p className="text-lg font-medium text-white mb-1">
                          Auto-Select or Choose Node
                        </p>
                        <p className="text-sm text-zinc-400 font-mono text-xs">
                          Click or drop files anywhere to choose recipient
                        </p>
                      </motion.div>
                    ) : (
                      <div className="flex flex-col items-center">
                        <p className="text-lg font-medium text-zinc-400 mb-1">Waiting for nearby nodes...</p>
                        <p className="text-xs text-zinc-500 max-w-xs leading-relaxed">
                          Open this app on another device nearby to connect instantly and start casting.
                        </p>
                      </div>
                    )}
                  </motion.div>
                  <div className="mt-3.5 flex flex-wrap gap-2 items-center justify-between text-[11px] font-mono text-zinc-500 px-2 select-none">
                    <span className="flex items-center gap-1.5 hover:text-cyan-400 transition-colors">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/50" />
                      Secure Limit: 2 GB
                    </span>
                    <span className="flex items-center gap-1.5 hover:text-rose-400 transition-colors">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400/40" />
                      Executables & scripts blocked for security
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="transfer-progress"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="w-full max-w-lg mx-auto pb-8"
            >
              <div className="liquid-frost rounded-3xl p-8 relative overflow-hidden rainbow-border shadow-2xl">
                {/* Progress bar background with active moving rainbow gradient */}
                <div className="absolute top-0 left-0 h-1.5 bg-white/10 w-full overflow-hidden">
                  <div 
                    className="h-full rainbow-progress transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>

                <div className="flex justify-between items-start mb-8">
                  <div>
                    <h3 className="text-xl font-medium text-zinc-150 flex items-center gap-3">
                      {transferState === 'queued' && 'Queued for Transfer'}
                      {transferState === 'encrypting' && 'Encrypting Payload'}
                      {transferState === 'calling' && 'Awaiting Acknowledgment'}
                      {transferState === 'receiving' && 'Incoming Transmission'}
                      {transferState === 'transferring' && 'Quantum Sync Active'}
                      {transferState === 'verifying' && 'Verifying Integrity'}
                    </h3>
                    <div className="text-zinc-400 mt-1.5 text-sm font-mono tracking-wide">
                      {transferState === 'encrypting' && 'Establishing secure channel...'}
                      {transferState === 'transferring' && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-cyan-400 font-semibold">
                            {formatBytes(transferredBytes)} <span className="text-zinc-650">/</span> {formatBytes(currentTotalSize)}
                          </span>
                          <span className="w-1 h-1 rounded-full bg-zinc-700" />
                          <span>{formatBytes(transferSpeed)}/s</span>
                          <span className="w-1 h-1 rounded-full bg-zinc-700" />
                          <span className="text-zinc-300">{formatETA(etaSeconds)}</span>
                        </div>
                      )}
                      {transferState === 'verifying' && 'Checksum complete.'}
                    </div>
                  </div>
                  <button 
                    onClick={cancelTransfer}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors shadow-sm"
                  >
                    <X className="w-4 h-4 text-zinc-300" />
                  </button>
                </div>

                <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-5 flex flex-col gap-4 mb-8 backdrop-blur-md">
                  <div className="flex items-center gap-4">
                    <FileTypeIcon 
                      filename={incomingOffer ? incomingOffer.filesInfo[0]?.name : selectedFiles[0]?.name}
                      isMultiple={(incomingOffer ? incomingOffer.filesInfo.length : selectedFiles.length) > 1}
                      className="w-8 h-8 text-cyan-400/80 shrink-0" 
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-zinc-200 font-medium truncate">
                        {incomingOffer 
                          ? (incomingOffer.filesInfo.length > 1 
                             ? `${incomingOffer.filesInfo.length} files` 
                             : incomingOffer.filesInfo[0].name)
                          : (selectedFiles.length > 1 
                             ? `${selectedFiles.length} files` 
                             : selectedFiles[0]?.name)}
                      </p>
                      <p className="text-zinc-500 text-sm font-mono mt-1">
                        {formatBytes(incomingOffer 
                          ? incomingOffer.filesInfo.reduce((acc, f) => acc + f.size, 0)
                          : selectedFiles.reduce((acc, f) => acc + f.size, 0))}
                      </p>
                    </div>
                  </div>

                  {((incomingOffer ? incomingOffer.filesInfo.length : selectedFiles.length) > 1 || ['transferring', 'queued', 'encrypting', 'calling', 'verifying'].includes(transferState)) && (
                    <div className="pt-2 border-t border-white/10 text-xs">
                      {((incomingOffer ? incomingOffer.filesInfo.length : selectedFiles.length) > 1) && (
                        <>
                          <div className="flex items-center justify-between text-zinc-400 mb-2 font-mono">
                            <span>Queue ({Math.min(currentFileIndex + 1, incomingOffer ? incomingOffer.filesInfo.length : selectedFiles.length)}/{incomingOffer ? incomingOffer.filesInfo.length : selectedFiles.length})</span>
                          </div>
                          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 no-scrollbar">
                            {(incomingOffer ? incomingOffer.filesInfo : selectedFiles).map((file, idx) => (
                              <div 
                                key={idx}
                                className={cn(
                                  "h-1.5 flex-1 min-w-[12px] max-w-[32px] rounded-full transition-all duration-300",
                                  idx < currentFileIndex ? "bg-cyan-700" : 
                                  idx === currentFileIndex && ['transferring', 'queued', 'encrypting', 'calling', 'verifying'].includes(transferState) ? "rainbow-progress animate-pulse shadow-[0_0_8px_#22d3ee]" : 
                                  idx === currentFileIndex && transferState === 'completed' ? "bg-cyan-700" : 
                                  "bg-white/10"
                                )}
                                title={file.name}
                              />
                            ))}
                          </div>
                        </>
                      )}
                      
                      {['transferring', 'queued', 'encrypting', 'calling', 'verifying'].includes(transferState) && (
                         <div className="flex items-center gap-2 text-cyan-400/80 mt-1 font-medium tracking-wide truncate">
                           <FileTypeIcon filename={(incomingOffer ? incomingOffer.filesInfo : selectedFiles)[currentFileIndex]?.name} className="w-4 h-4 shrink-0" />
                           <span className="truncate">{(incomingOffer ? incomingOffer.filesInfo : selectedFiles)[currentFileIndex]?.name}</span>
                         </div>
                      )}
                    </div>
                  )}
                </div>

                {transferState === 'receiving' ? (
                  <div className="flex gap-4">
                    <button 
                      onClick={declineOffer}
                      className="flex-1 py-3 rounded-xl bg-zinc-900 border border-white/10 text-zinc-300 font-medium hover:bg-zinc-800 transition-colors"
                    >
                      Decline
                    </button>
                    <button 
                      onClick={acceptOffer}
                      className="flex-1 py-3 rounded-xl bg-cyan-500 text-zinc-950 font-bold hover:bg-cyan-400 transition-colors shadow-[0_0_20px_rgba(34,211,238,0.4)] rainbow-border"
                    >
                      Accept
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col w-full relative">
                    <div className="relative w-full h-32">
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="text-6xl tracking-tight font-mono font-light text-cyan-400 drop-shadow-[0_0_15px_rgba(34,211,238,0.5)]">
                          {progress.toFixed(0)}<span className="text-3xl text-cyan-500/50 ml-1">%</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Global Drag Overlay */}
      <AnimatePresence>
        {dragActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/60 backdrop-blur-xl p-8 pointer-events-none"
          >
            <div className="absolute inset-0 bg-gradient-to-tr from-cyan-500/10 via-rose-500/10 to-violet-500/10 animate-pulse pointer-events-none" />
            
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
              <div className="absolute top-[20%] left-[20%] w-[300px] h-[300px] rounded-full bg-cyan-400/25 blur-[80px]" style={{ animation: 'liquid-drift-1 10s infinite' }} />
              <div className="absolute bottom-[20%] right-[20%] w-[350px] h-[350px] rounded-full bg-rose-500/25 blur-[90px]" style={{ animation: 'liquid-drift-2 12s infinite' }} />
            </div>

            <motion.div
              initial={{ scale: 0.9, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 15 }}
              className="relative px-12 py-16 rounded-3xl liquid-frost text-center border-dashed border-2 border-cyan-400/50 max-w-md mx-auto shadow-[0_0_50px_rgba(34,211,238,0.25)] rainbow-border flex flex-col items-center"
            >
              <div className="w-20 h-20 rounded-2xl bg-cyan-500 text-zinc-950 flex items-center justify-center mb-6 shadow-[0_0_30px_#22d3ee] animate-bounce">
                <Send className="w-10 h-10 translate-x-0.5 -translate-y-0.5" />
              </div>
              
              <h2 className="text-3xl font-extrabold rainbow-text mb-4 uppercase tracking-wider">
                Release to Cast
              </h2>
              
              <p className="text-zinc-200 text-base max-w-xs leading-relaxed font-semibold">
                {selectedDevice 
                  ? `Transmit directly to node "${devices.find(d => d.id === selectedDevice)?.name || 'device'}"`
                  : "Drop anywhere on screen to choose target node and transmit!"}
              </p>

              <div className="mt-8 flex items-center gap-2 text-xs font-mono text-cyan-400 bg-cyan-950/40 px-4 py-2 rounded-full border border-cyan-400/20">
                <Activity className="w-4 h-4 animate-pulse" />
                <span>ANYWHERE DROP ACTIVE</span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Target Node Selector Modal (AirDrop Flow) */}
      <AnimatePresence>
        {showDeviceSelector && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-md p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 15 }}
              className="w-full max-w-md liquid-frost rounded-3xl p-6 relative shadow-2xl rainbow-border"
            >
              <button 
                onClick={() => {
                  setShowDeviceSelector(false);
                  setPendingFiles([]);
                }}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors"
                id="close-device-selector"
              >
                <X className="w-4 h-4 text-zinc-400" />
              </button>

              <h3 className="text-xl font-bold text-zinc-100 mb-2 flex items-center gap-2">
                <Send className="w-5 h-5 text-cyan-400 animate-pulse" />
                Select Target Node
              </h3>
              
              <p className="text-sm text-zinc-400 mb-6 font-mono">
                Which nearby node should receive {pendingFiles.length} {pendingFiles.length === 1 ? 'file' : 'files'}?
              </p>

              <div className="flex flex-col gap-3 max-h-60 overflow-y-auto pr-1 no-scrollbar">
                {devices.map((device) => (
                  <button
                    key={device.id}
                    onClick={() => {
                      setSelectedDevice(device.id);
                      setShowDeviceSelector(false);
                      if (pendingFiles.length > 0) {
                        sendFiles(device.id, pendingFiles);
                        setPendingFiles([]);
                      }
                    }}
                    className="w-full flex items-center justify-between p-4 rounded-2xl liquid-frost hover:bg-white/[0.04] transition-all duration-300 border border-white/5 group text-left"
                    id={`target-device-${device.id}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-white/[0.03] flex items-center justify-center border border-white/10 shrink-0">
                        <MonitorSmartphone className="w-5 h-5 text-cyan-400 group-hover:text-cyan-300 transition-colors" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-mono text-zinc-200 text-sm font-semibold truncate max-w-[180px]">{device.name}</p>
                        <p className="text-xs text-zinc-500 font-mono">ID: {device.id.substring(0, 8)}</p>
                      </div>
                    </div>
                    <div className="px-4 py-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 rounded-xl text-xs font-mono text-cyan-400 font-bold transition-all shrink-0">
                      Cast
                    </div>
                  </button>
                ))}
              </div>

              <div className="mt-6 pt-4 border-t border-white/5 flex gap-3">
                <button
                  onClick={() => {
                    setShowDeviceSelector(false);
                    setPendingFiles([]);
                  }}
                  className="flex-1 py-3 rounded-xl bg-zinc-900 border border-white/10 text-zinc-400 text-sm font-medium hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* No Available Devices Modal */}
      <AnimatePresence>
        {showNoDevicesModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-45 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 15 }}
              className="w-full max-w-md liquid-frost rounded-3xl p-8 relative shadow-2xl rainbow-border text-center flex flex-col items-center"
            >
              <button 
                onClick={() => {
                  setShowNoDevicesModal(false);
                  setPendingFiles([]);
                }}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors"
                id="close-no-device-modal"
              >
                <X className="w-4 h-4 text-zinc-400" />
              </button>

              <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center mb-6 text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)]">
                <AlertCircle className="w-8 h-8 font-light animate-pulse" />
              </div>

              <h3 className="text-xl font-bold text-zinc-150 mb-3">
                No Active Receivers Found
              </h3>
              
              <p className="text-zinc-400 text-sm leading-relaxed mb-6 font-sans">
                Nexus Drop relies on secure P2P channels. Please open this app on another PC, Mac, phone, or tablet nearby to start casting your files instantly.
              </p>

              <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-4 w-full text-left flex flex-col gap-3.5 mb-6 font-mono text-xs">
                <div className="flex gap-2.5 items-start">
                  <span className="text-cyan-400 font-bold">1.</span>
                  <span className="text-zinc-300">Open this app URL in split screen or on another nearby device</span>
                </div>
                <div className="flex gap-2.5 items-start">
                  <span className="text-cyan-400 font-bold">2.</span>
                  <span className="text-zinc-300">Wait for your target device to appear in "Nearby Nodes"</span>
                </div>
                <div className="flex gap-2.5 items-start">
                  <span className="text-cyan-400 font-bold">3.</span>
                  <span className="text-zinc-300">Choose the node to receive files securely!</span>
                </div>
              </div>

              <button
                onClick={() => {
                  setShowNoDevicesModal(false);
                  setPendingFiles([]);
                }}
                className="w-full py-3.5 rounded-xl bg-cyan-500 text-zinc-950 font-bold hover:bg-cyan-400 transition-all shadow-[0_0_20px_rgba(34,211,238,0.3)]"
              >
                I Understand
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

