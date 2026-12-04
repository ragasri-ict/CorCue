interface CorcueLogoProps {
  variant?: "dark" | "light";
  height?: number;
}

/**
 * Approved CorCue C/Q cardiac monogram + wordmark (`branding/corcue-approved-logo.png`).
 * Preserves exact approved geometry, proportions, and maroon/black identity without distortion.
 */
export function CorcueLogo({ variant = "dark", height = 26 }: CorcueLogoProps) {
  const src = variant === "light" ? "/brand/corcue-logo-light.png" : "/brand/corcue-logo-dark.png";
  return (
    <span className="brand-mark">
      <img
        src={src}
        alt="CorCue"
        height={height}
        style={{ height, width: "auto", display: "block", objectFit: "contain" }}
      />
    </span>
  );
}
