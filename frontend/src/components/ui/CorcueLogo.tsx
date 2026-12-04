/**
 * Original Corcue emblem: two independent physiological evidence rails (electrical & mechanical)
 * converging onto a precision alignment reticle. No heartbeat peaks, medical crosses, shields,
 * sparkles, or gradients.
 */
export function CorcueLogo() {
  return (
    <span className="brand-mark">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="16" height="16" rx="2" stroke="#2c3a4e" strokeWidth="1.2" />
        <line x1="3.5" y1="6.5" x2="10.5" y2="6.5" stroke="#2EE59D" strokeWidth="1.6" strokeLinecap="square" />
        <line x1="3.5" y1="11.5" x2="10.5" y2="11.5" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="square" />
        <line x1="12.5" y1="4.5" x2="12.5" y2="13.5" stroke="#E6EDF5" strokeWidth="1.4" />
        <circle cx="12.5" cy="9" r="1.6" fill="#F59E0B" />
      </svg>
      <span className="brand-wordmark">Corcue</span>
    </span>
  );
}
