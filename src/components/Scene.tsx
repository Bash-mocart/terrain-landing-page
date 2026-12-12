import Image from "next/image";

/** A painted scene from public/illustrations, cut out onto the page.
 *  Decorative (alt=""), sized by height so every scene lines up. */
export function Scene({ name, className = "" }: { name: string; className?: string }) {
  return (
    <Image
      src={`/illustrations/${name}.webp`}
      alt=""
      width={0}
      height={0}
      sizes="240px"
      priority
      className={`h-[160px] w-auto ${className}`}
    />
  );
}
