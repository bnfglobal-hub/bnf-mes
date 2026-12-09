/** 화면을 옮길 때마다 새로 붙어서 진입 애니메이션(.page-enter)을 다시 재생한다. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
