/** Recall pen mark on a blue tile. */
export function Logo({ size = 20 }: { size?: number }) {
  const pad = size >= 32 ? 'p-3 rounded-xl shadow-lg' : 'p-2 rounded-lg';
  return (
    <div className={`bg-blue-600 ${pad}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m12 19 7-7 3 3-7 7-3-3z" />
        <path d="m18 13-1.5-7.5L2 2l5.5 14.5L13 18l5-5z" />
        <path d="m2 2 7.586 7.586" />
        <circle cx="11" cy="11" r="2" />
      </svg>
    </div>
  );
}
