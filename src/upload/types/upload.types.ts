export enum FileType {
  IMAGE = 'IMAGE',
  PDF = 'PDF',
  AUDIO = 'AUDIO',
  VIDEO = 'VIDEO',
}

export interface AllowedFileConfig {
  fileType: FileType;
  maxSize: number; // in bytes
}

export const ALLOWED_MIME_TYPES: Record<string, AllowedFileConfig> = {
  // Images (Max 5MB)
  'image/jpeg': { fileType: FileType.IMAGE, maxSize: 5 * 1024 * 1024 },
  'image/jpg': { fileType: FileType.IMAGE, maxSize: 5 * 1024 * 1024 },
  'image/png': { fileType: FileType.IMAGE, maxSize: 5 * 1024 * 1024 },
  'image/gif': { fileType: FileType.IMAGE, maxSize: 5 * 1024 * 1024 },
  'image/webp': { fileType: FileType.IMAGE, maxSize: 5 * 1024 * 1024 },
  'image/svg+xml': { fileType: FileType.IMAGE, maxSize: 5 * 1024 * 1024 },

  // PDF (Max 10MB)
  'application/pdf': { fileType: FileType.PDF, maxSize: 10 * 1024 * 1024 },

  // Audio (Max 20MB)
  'audio/mpeg': { fileType: FileType.AUDIO, maxSize: 20 * 1024 * 1024 },
  'audio/mp3': { fileType: FileType.AUDIO, maxSize: 20 * 1024 * 1024 },
  'audio/ogg': { fileType: FileType.AUDIO, maxSize: 20 * 1024 * 1024 },
  'audio/wav': { fileType: FileType.AUDIO, maxSize: 20 * 1024 * 1024 },
  'audio/x-wav': { fileType: FileType.AUDIO, maxSize: 20 * 1024 * 1024 },
  'audio/webm': { fileType: FileType.AUDIO, maxSize: 20 * 1024 * 1024 },
  'audio/aac': { fileType: FileType.AUDIO, maxSize: 20 * 1024 * 1024 },
  'audio/x-aac': { fileType: FileType.AUDIO, maxSize: 20 * 1024 * 1024 },
  'audio/mp4': { fileType: FileType.AUDIO, maxSize: 20 * 1024 * 1024 },

  // Video (Max 100MB)
  'video/mp4': { fileType: FileType.VIDEO, maxSize: 100 * 1024 * 1024 },
  'video/mpeg': { fileType: FileType.VIDEO, maxSize: 100 * 1024 * 1024 },
  'video/ogg': { fileType: FileType.VIDEO, maxSize: 100 * 1024 * 1024 },
  'video/webm': { fileType: FileType.VIDEO, maxSize: 100 * 1024 * 1024 },
  'video/quicktime': { fileType: FileType.VIDEO, maxSize: 100 * 1024 * 1024 },
  'video/x-msvideo': { fileType: FileType.VIDEO, maxSize: 100 * 1024 * 1024 },
};
