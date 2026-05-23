import React from 'react';
import { 
  File, 
  Files, 
  Image as ImageIcon, 
  Video, 
  Music, 
  FileText, 
  FileCode, 
  FileArchive, 
  FileSpreadsheet, 
  FileX, 
  FileJson
} from 'lucide-react';

interface FileTypeIconProps {
  filename?: string;
  isMultiple?: boolean;
  className?: string;
}

export function FileTypeIcon({ filename, isMultiple, className }: FileTypeIconProps) {
  if (isMultiple) {
    return <Files className={className} />;
  }

  if (!filename) {
    return <File className={className} />;
  }

  const nameLower = filename.toLowerCase();
  
  if (nameLower.match(/\.(jpg|jpeg|png|gif|webp|svg|bmp|ico|tiff)$/)) {
    return <ImageIcon className={className} />;
  }
  
  if (nameLower.match(/\.(mp4|webm|ogg|mov|avi|mkv|wmv|flv)$/)) {
    return <Video className={className} />;
  }

  if (nameLower.match(/\.(mp3|wav|flac|aac|m4a|wma)$/)) {
    return <Music className={className} />;
  }

  if (nameLower.match(/\.(zip|tar|gz|rar|7z|bz2)$/)) {
    return <FileArchive className={className} />;
  }

  if (nameLower.match(/\.(pdf|doc|docx|txt|rtf|odt)$/)) {
    return <FileText className={className} />;
  }

  if (nameLower.match(/\.(csv|xls|xlsx)$/)) {
    return <FileSpreadsheet className={className} />;
  }

  if (nameLower.match(/\.(js|jsx|ts|tsx|html|css|py|java|c|cpp|go|rs|php|rb|sql)$/)) {
    return <FileCode className={className} />;
  }

  if (nameLower.match(/\.(json|xml|yaml|yml)$/)) {
    return <FileJson className={className} />;
  }

  // Windows Executable / potentially dangerous types could have FileX (though they might be blocked before hitting here anyway)
  if (nameLower.match(/\.(exe|bat|msi|dll|sh|cmd)$/)) {
    return <FileX className={className} />;
  }

  return <File className={className} />;
}
