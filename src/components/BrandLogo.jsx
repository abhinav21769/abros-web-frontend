// The "shared stem" mark: an A and an H that share one upright, with a medical
// cross where they meet. Its two colours follow the surface it sits on.
export default function BrandLogo({ size = 28, className = "" }) {
  return (
    <svg
      className={`brand-logo ${className}`.trim()}
      viewBox="17 32 221 192"
      height={size}
      width={Math.round((size * 221) / 192)}
      aria-hidden="true"
    >
      <path
        fill="var(--logo-a)"
        d="M17.34 224L128.19 32L174 32L174 83.27L173 83.27L173 86.27L140 86.27L140 83.27L139 83.27L118.95 118L121.95 118L104.05 149L101.05 149L57.75 224ZM139 183.73L140 183.73L140 180.73L173 180.73L173 183.73L174 183.73L174 224L139 224Z"
      />
      <path
        fill="var(--logo-b)"
        d="M203 32L238 32L238 224L203 224L203 149L200 149L200 118L203 118Z"
      />
      <path
        fill="var(--logo-a)"
        d="M119.53 117L139 117L139 83.27L174 83.27L174 117L203 117L203 150L174 150L174 183.73L139 183.73L139 150L100.47 150Z"
      />
    </svg>
  );
}
