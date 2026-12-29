import React from 'react';

export const LIBRARYPRO_LOGO_SRC = '/assets/aistudio/Library_Pro_Academic_Emblem_86082372.png';

interface LibraryProLogoProps {
  /** Pixel size preset or responsive classes applied via className */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  /** Optional subtle golden border ring */
  ring?: boolean;
  /** Additional wrapper classes */
  className?: string;
  /** Accessible label */
  alt?: string;
}

const SIZE_CLASSES: Record<NonNullable<LibraryProLogoProps['size']>, string> = {
  xs: 'w-7 h-7',
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-10 h-10',
  xl: 'w-14 h-14',
  '2xl': 'w-20 h-20',
};

/**
 * Displays the official uploaded LibraryPro Academic Emblem preserving original
 * colors, typography, and proportions across light and dark backgrounds.
 */
export const LibraryProLogo: React.FC<LibraryProLogoProps> = ({
  size = 'md',
  ring = true,
  className = '',
  alt = 'LibraryPro',
}) => {
  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-full bg-white overflow-hidden shrink-0 flex items-center justify-center ${
        ring ? 'ring-2 ring-amber-400/80 shadow-sm' : ''
      } ${className}`}
    >
      <img
        src={LIBRARYPRO_LOGO_SRC}
        alt={alt}
        width={1254}
        height={1254}
        className="w-full h-full object-contain"
        decoding="async"
      />
    </div>
  );
};
