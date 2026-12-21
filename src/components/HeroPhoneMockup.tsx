import Image from "next/image";
import { sitePath } from "@/lib/site-config";

const CLOUDINARY = "https://res.cloudinary.com/drstfd8gs/image/upload/f_auto,q_auto,w_480";

/** Real screenshots of Ava on WhatsApp, stored compressed on Cloudinary. */
const SCREENS = {
  message: { src: `${CLOUDINARY}/isitreal/hero/ava-chat-forward.webp`, alt: "Ava on WhatsApp checking a forwarded ₦50,000 OPay relief fund link" },
  result: { src: `${CLOUDINARY}/isitreal/hero/ava-chat-scam.webp`, alt: "Ava checking a suspicious bank alert and warning about its shortened link" },
} as const;

type PhoneMockupProps = {
  className: string;
  screen: keyof typeof SCREENS;
};

// Phone heights are set so the screen is exactly 720:1560, the screenshots' shape: nothing is cropped.
function PhoneMockup({ className, screen }: PhoneMockupProps) {
  const shot = SCREENS[screen];
  return (
    <div
      className={`absolute h-[313px] w-[150px] min-[390px]:h-[378px] min-[390px]:w-[180px] sm:h-[441px] sm:w-[210px] lg:h-[482px] lg:w-[230px] ${className}`}
    >
      <div className={screen === "message" ? "hero-phone-enter-left h-full w-full" : "hero-phone-enter-right h-full w-full"}>
        <div className="h-full w-full">
          {/* Android side keys: volume rocker and power, both on the right */}
          <div className="absolute -right-[3px] top-[64px] h-[46px] w-[3px] rounded-r-sm bg-[#3a3a3c] sm:top-[84px] sm:h-[56px]" />
          <div className="absolute -right-[3px] top-[122px] h-[26px] w-[3px] rounded-r-sm bg-[#3a3a3c] sm:top-[156px] sm:h-[32px]" />

          <div className="relative h-full w-full rounded-[1.3rem] bg-[#18181b] p-[5px] shadow-[0_24px_50px_rgba(0,0,0,0.22)] sm:p-[6px] lg:rounded-[1.5rem] lg:p-[7px]">
            <div className="relative h-full w-full overflow-hidden rounded-[1rem] bg-[#efe7dc] lg:rounded-[1.1rem]">
              <Image
                src={shot.src}
                alt={shot.alt}
                fill
                unoptimized
                priority
                draggable={false}
                sizes="230px"
                className="object-fill"
              />
              {/* Punch-hole front camera */}
              <div className="absolute left-1/2 top-[5px] z-10 size-[8px] -translate-x-1/2 rounded-full bg-[#0b0b0c] ring-1 ring-white/10 sm:top-[6px] sm:size-[10px] lg:size-[11px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CloudAsset({ className, side }: { className: string; side: "left" | "right" }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute aspect-[1316/512] ${className}`}>
      <div className={`hero-cloud-enter-${side} h-full w-full`}>
        <Image
          src={sitePath("/hero-cloud.webp")}
          alt=""
          width={1316}
          height={512}
          sizes="(max-width: 768px) 56vw, 384px"
          className="h-full w-full object-contain drop-shadow-[0_10px_18px_rgba(151,171,189,0.28)]"
        />
      </div>
    </div>
  );
}

export default function HeroPhoneMockup() {
  return (
    <div
      className="relative mt-36 h-[460px] w-full min-[390px]:h-[530px] sm:h-[670px] lg:h-[700px]"
      aria-hidden="true"
    >
      <div className="relative isolate mx-auto h-full w-full max-w-4xl origin-top scale-[1.2]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
          <Image
            src={sitePath("/hero-portal-art.webp")}
            alt=""
            width={1890}
            height={1912}
            sizes="(max-width: 639px) 450px, 600px"
            priority
            unoptimized
            draggable={false}
            className="absolute left-1/2 top-[164px] block h-auto w-[calc(100vw+3rem)] max-w-[450px] -translate-x-1/2 -translate-y-1/2 scale-y-[1.24] [mask-image:radial-gradient(ellipse_at_center,black_50%,transparent_82%)] min-[390px]:top-[204px] sm:top-[224px] sm:max-w-[640px] sm:w-[86%] lg:top-[244px]"
          />
        </div>

        <PhoneMockup
          className="top-[14px] left-[calc(50%-126px)] z-20 rotate-[-9deg] min-[390px]:top-[24px] min-[390px]:left-[calc(50%-155px)] sm:left-[calc(50%-182px)] lg:left-[calc(50%-205px)]"
          screen="message"
        />
        <PhoneMockup
          className="top-[8px] left-[calc(50%-18px)] z-10 rotate-[11deg] min-[390px]:top-[12px] sm:left-[calc(50%-18px)]"
          screen="result"
        />

        <CloudAsset
          side="left"
          className="left-[calc(50%-250px)] top-[6%] z-30 h-[60px] w-[44vw] max-w-[256px] min-[390px]:left-[calc(50%-330px)] min-[390px]:h-[72px] min-[390px]:w-[230px] sm:left-[calc(50%-370px)] sm:top-[6%] sm:h-[90px] sm:w-[250px]"
        />
        <CloudAsset
          side="right"
          className="left-[calc(50%+5px)] bottom-[18%] z-30 h-[62px] w-[56vw] max-w-[344px] sm:left-[calc(50%+30px)] sm:bottom-[130px] sm:h-[110px] sm:w-[320px]"
        />
      </div>
    </div>
  );
}
