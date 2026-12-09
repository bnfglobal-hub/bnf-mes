import Image from "next/image";

const SRC = {
  cart: "/illustrations/empty-cart.webp",
  orders: "/illustrations/empty-orders.webp",
  search: "/illustrations/empty-search.webp",
  notice: "/illustrations/empty-notice.webp",
  delivery: "/illustrations/delivery-ready.webp",
} as const;

/** 빈 화면용 그림(원본 800×450). 다크 모드에서는 살짝 흐리게. */
export function EmptyIllustration({ kind, className = "" }: { kind: keyof typeof SRC; className?: string }) {
  return (
    <Image
      src={SRC[kind]}
      alt=""
      aria-hidden
      width={800}
      height={450}
      sizes="240px"
      className={`h-auto w-60 select-none rounded-2xl mix-blend-multiply dark:opacity-70 dark:mix-blend-normal ${className}`}
      draggable={false}
    />
  );
}
