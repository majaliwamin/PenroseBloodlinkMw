interface LogoProps {
  size?: number;
  /** Legacy API retained for existing callers; the shared asset has no inline IDs. */
  idPrefix?: string;
}

/** Shared vector brand mark; the login, sidebar and favicon use the same geometry. */
export function Logo({ size = 96 }: LogoProps) {
  return (
    <img
      className="brand-mark"
      src="/logo.svg"
      alt="Penrose BloodlinkMw logo"
      width={size}
      height={size}
      decoding="async"
    />
  );
}
