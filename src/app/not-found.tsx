import Image from "next/image";
import { sitePath } from "@/lib/site-config";

const serif = { fontFamily: "var(--font-lora), Georgia, serif" };

export default function NotFound() {
  return (
    <section className="flex min-h-[72vh] flex-1 items-center justify-center overflow-hidden bg-[#f7f7f7] px-5 py-16">
      <div className="relative isolate flex min-h-[420px] w-full max-w-2xl flex-col items-center justify-center px-6 py-16 text-center sm:min-h-[500px] sm:px-12">
        <Image
          src={sitePath("/hero-cloud.webp")}
          alt=""
          aria-hidden="true"
          width={768}
          height={299}
          className="pointer-events-none absolute -left-12 top-3 z-20 w-[145px] select-none drop-shadow-[0_8px_12px_rgba(57,55,55,0.12)] sm:-left-20 sm:top-5 sm:w-[220px]"
        />
        <Image
          src={sitePath("/hero-cloud.webp")}
          alt=""
          aria-hidden="true"
          width={768}
          height={299}
          className="pointer-events-none absolute -right-14 bottom-1 z-20 w-[165px] -scale-x-100 select-none drop-shadow-[0_8px_12px_rgba(57,55,55,0.12)] sm:-right-20 sm:bottom-4 sm:w-[240px]"
        />
        <p className="relative z-10 text-[clamp(10rem,33vw,17rem)] leading-[0.78] tracking-[-0.09em] text-[#393737]" style={serif}>
          404
        </p>
        <h1 className="relative z-10 mt-6 text-lg font-medium tracking-tight text-[#6c6b6b] sm:mt-8 sm:text-2xl" style={serif}>
          Page not found
        </h1>
      </div>
    </section>
  );
}
