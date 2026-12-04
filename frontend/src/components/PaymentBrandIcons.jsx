import React, { useState } from 'react';
import clickLogoLight from '../assets/click-logo.png';
import clickLogoDark from '../assets/click-logo-dark.png';
import paymeLogoLight from '../assets/payme-logo.png';
import paymeLogoDark from '../assets/payme-logo-dark.png';

function BrandImageLogo({
  lightSrc,
  darkSrc,
  alt,
  fallbackText,
  fallbackClassName,
  className = 'mx-auto max-h-6 max-w-[84px] object-contain',
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <span className={`text-sm font-extrabold tracking-tight ${fallbackClassName}`}>
        {fallbackText}
      </span>
    );
  }

  return (
    <>
      <img
        src={lightSrc}
        alt={alt}
        onError={() => setImgFailed(true)}
        className={`${className} block dark:hidden`}
      />
      <img
        src={darkSrc}
        alt={alt}
        onError={() => setImgFailed(true)}
        className={`${className} hidden dark:block`}
      />
    </>
  );
}

/**
 * Click payment logo rendered directly on the button surface without any inner frame.
 */
export function ClickBrandLogo({ className = 'mx-auto max-h-6 max-w-[84px] object-contain' }) {
  return (
    <BrandImageLogo
      lightSrc={clickLogoLight}
      darkSrc={clickLogoDark}
      alt="Click"
      fallbackText="click"
      fallbackClassName="text-sky-600 dark:text-sky-300"
      className={className}
    />
  );
}

/**
 * Payme payment logo rendered directly on the button surface without any inner frame.
 */
export function PaymeBrandLogo({ className = 'mx-auto max-h-6 max-w-[84px] object-contain' }) {
  return (
    <BrandImageLogo
      lightSrc={paymeLogoLight}
      darkSrc={paymeLogoDark}
      alt="Payme"
      fallbackText="Payme"
      fallbackClassName="text-teal-600 dark:text-teal-300"
      className={className}
    />
  );
}
