import logo from "../assets/logo.png";

// Brand mark. Clipped to a circle on a white backing so it reads on both
// light pages and the dark-green sidebar.
export function Logo({ size = 40, className = "" }) {
  return (
    <img
      src={logo}
      alt=""
      width={size}
      height={size}
      className={`shrink-0 rounded-full bg-white object-contain ${className}`}
    />
  );
}
