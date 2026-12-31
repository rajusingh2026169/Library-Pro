import React, { useRef, useState } from 'react';
import { Camera, Loader2, Trash2, Upload, AlertCircle } from 'lucide-react';
import { processAndUploadStudentPhoto } from '../../utils/studentPhoto';

interface StudentPhotoUploadProps {
  value: string;
  onChange: (photoUrl: string) => void;
  fullName?: string;
  libraryId: string;
  studentCode?: string;
  isHindi?: boolean;
}

export const StudentPhotoUpload: React.FC<StudentPhotoUploadProps> = ({
  value,
  onChange,
  fullName = '',
  libraryId,
  studentCode,
  isHindi = false,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageBroken, setImageBroken] = useState(false);

  const initials =
    fullName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'ST';

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    setError(null);
    setImageBroken(false);
    setIsUploading(true);
    try {
      const result = await processAndUploadStudentPhoto(file, libraryId, studentCode);
      onChange(result.photoUrl);
    } catch (err: any) {
      setError(err?.message || (isHindi ? 'फोटो अपलोड नहीं हो सकी।' : 'Could not upload photo.'));
    } finally {
      setIsUploading(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleFile(file);
  };

  const showPreviewImage = Boolean(value) && !imageBroken;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`flex flex-col sm:flex-row sm:items-center gap-3.5 p-3.5 rounded-xl border-2 border-dashed transition-colors ${
        isDragging
          ? 'border-indigo-500 bg-indigo-50/70'
          : 'border-slate-200 bg-slate-50/80 hover:border-indigo-300'
      }`}
    >
      {/* Avatar preview */}
      <div className="relative w-16 h-16 sm:w-18 sm:h-18 rounded-2xl overflow-hidden shrink-0 border-2 border-white shadow-sm bg-indigo-100 flex items-center justify-center self-start sm:self-center">
        {isUploading ? (
          <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
        ) : showPreviewImage ? (
          <img
            src={value}
            alt={fullName || 'Student photo'}
            onError={() => setImageBroken(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-lg font-black text-indigo-700 tracking-tight">{initials}</span>
        )}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isUploading}
          aria-label={isHindi ? 'फोटो चुनें' : 'Choose student photo'}
          className="absolute bottom-0.5 right-0.5 w-6 h-6 rounded-lg bg-slate-900/80 hover:bg-indigo-600 text-white flex items-center justify-center transition cursor-pointer disabled:opacity-50"
        >
          <Camera className="w-3 h-3" />
        </button>
      </div>

      {/* Upload controls */}
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={isUploading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-60"
          >
            {isUploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>
              {isUploading
                ? isHindi
                  ? 'अपलोड हो रहा है...'
                  : 'Uploading...'
                : value
                ? isHindi
                  ? 'फोटो बदलें'
                  : 'Change Photo'
                : isHindi
                ? 'फोटो अपलोड करें'
                : 'Upload Photo'}
            </span>
          </button>

          {value && !isUploading && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setImageBroken(false);
                onChange('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isHindi ? 'हटाएं' : 'Remove'}</span>
            </button>
          )}
        </div>

        <p className="text-[11px] text-slate-500">
          {isHindi
            ? 'JPG, PNG या WebP फोटो चुनें (अधिकतम 5 MB)। फोटो अपने-आप क्रॉप और रिज़ाइज़ होगी।'
            : 'Click Upload or drag & drop JPG, PNG, or WebP (max 5 MB). Automatically cropped for ID cards.'}
        </p>

        {error && (
          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
    </div>
  );
};
