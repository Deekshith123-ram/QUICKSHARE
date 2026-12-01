import {
  AppWindow,
  File,
  FileArchive,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Laptop,
  Monitor,
  Music,
  Smartphone,
} from 'lucide-react';
import type { FileCategory, PlatformType } from '../types/quickshare';

interface PlatformIconProps {
  platform: PlatformType;
  className?: string;
}

export function PlatformIcon({ platform, className = 'w-5 h-5' }: PlatformIconProps) {
  switch (platform) {
    case 'Android':
    case 'iPhone':
      return <Smartphone className={className} aria-hidden="true" />;
    case 'Windows':
    case 'Linux':
      return <Monitor className={className} aria-hidden="true" />;
    case 'Mac':
      return <Laptop className={className} aria-hidden="true" />;
    default:
      return <Globe className={className} aria-hidden="true" />;
  }
}

interface FileCategoryIconProps {
  category: FileCategory;
  className?: string;
}

export function FileCategoryIcon({ category, className = 'w-5 h-5' }: FileCategoryIconProps) {
  switch (category) {
    case 'image':
      return <ImageIcon className={className} aria-hidden="true" />;
    case 'video':
      return <Film className={className} aria-hidden="true" />;
    case 'audio':
      return <Music className={className} aria-hidden="true" />;
    case 'pdf':
    case 'document':
      return <FileText className={className} aria-hidden="true" />;
    case 'archive':
      return <FileArchive className={className} aria-hidden="true" />;
    case 'application':
      return <AppWindow className={className} aria-hidden="true" />;
    default:
      return <File className={className} aria-hidden="true" />;
  }
}
