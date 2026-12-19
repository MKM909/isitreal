import Image from "next/image";

type PhoneMockupProps = {
  className: string;
  screen: "message" | "result";
};

function PhoneMockup({ className, screen }: PhoneMockupProps) {
  return (
    <div
      className={`absolute h-[300px] w-[150px] min-[390px]:h-[360px] min-[390px]:w-[180px] sm:h-[420px] sm:w-[210px] lg:h-[460px] lg:w-[230px] ${className}`}
    >
      <div className={screen === "message" ? "hero-phone-enter-left h-full w-full" : "hero-phone-enter-right h-full w-full"}>
        <div className="h-full w-full">
          <div className="absolute -left-[3px] top-[72px] h-[20px] w-[3px] rounded-l-sm bg-[#3a3a3c] sm:top-[92px]" />
          <div className="absolute -left-[3px] top-[105px] h-[34px] w-[3px] rounded-l-sm bg-[#3a3a3c] sm:top-[126px]" />
          <div className="absolute -right-[3px] top-[98px] h-[48px] w-[3px] rounded-r-sm bg-[#3a3a3c] sm:top-[120px]" />

          <div className="relative h-full w-full rounded-[2.5rem] bg-[#18181b] p-[6px] shadow-[0_24px_50px_rgba(0,0,0,0.22)] sm:p-[7px] lg:rounded-[2.75rem] lg:p-2">
            <div className="absolute top-[3px] left-1/2 z-30 h-[3px] w-10 -translate-x-1/2 rounded-full bg-[#2c2c2e]" />
            <div className="relative h-full w-full overflow-hidden rounded-[2.1rem] border border-black/5 bg-[#fbfbfa] font-sans text-[#252525] lg:rounded-[2.3rem]">
              <div className="absolute top-[10px] left-3 right-3 z-20 flex items-center justify-between text-[6px] font-semibold sm:top-3 sm:left-4 sm:right-4 sm:text-[8px]">
                <span>9:41</span>
                <span className="flex items-center gap-[2px]">
                  <span className="h-[5px] w-[8px] rounded-[2px] bg-[#252525] sm:h-[6px] sm:w-[10px]" />
                  <span className="h-[5px] w-[8px] rounded-[2px] border border-[#252525] sm:h-[6px] sm:w-[10px]" />
                </span>
              </div>
              <div className="absolute top-2 left-1/2 z-30 h-[21px] w-[72px] -translate-x-1/2 rounded-full bg-[#000000] sm:h-6 sm:w-[88px] lg:h-[26px] lg:w-[104px]" />

              {screen === "message" ? (
                <div className="px-3 pt-9 sm:px-4 sm:pt-11">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-[#0c7d53] text-[8px] font-bold text-white sm:h-7 sm:w-7 sm:text-[10px]">A</span>
                    <div>
                      <p className="text-[8px] font-semibold sm:text-[10px]">Ava</p>
                      <p className="text-[6px] text-neutral-500 sm:text-[8px]">Your fact-checking assistant</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#f0efef] px-1.5 py-1 text-[6px] text-neutral-600 sm:px-2 sm:text-[8px]">New check</span>
                </div>

                <p className="mt-4 text-[9px] font-semibold sm:mt-6 sm:text-[12px]">What should I check?</p>
                <div className="mt-2 rounded-xl border border-black/5 bg-white p-2 shadow-[0_4px_14px_rgba(0,0,0,0.04)] sm:mt-3 sm:rounded-2xl sm:p-3">
                  <p className="text-[6px] font-medium uppercase tracking-[0.1em] text-neutral-400 sm:text-[8px]">Forwarded message</p>
                  <p className="mt-1 text-[8px] leading-[1.35] text-neutral-700 sm:text-[10px]">
                    You have been selected for a cash reward. Claim it now at this link.
                  </p>
                  <span className="mt-2 inline-flex max-w-full truncate rounded-md bg-[#f4f5f2] px-1.5 py-1 text-[6px] text-[#0c7d53] sm:text-[8px]">claim-reward.example</span>
                </div>

                <div className="mt-3 flex items-center gap-1 text-[6px] text-neutral-500 sm:mt-4 sm:text-[8px]">
                  <span className="rounded-full bg-[#e9f3ed] px-1.5 py-1 text-[#0c7d53]">Message</span>
                  <span className="rounded-full bg-[#f0efef] px-1.5 py-1">Screenshot</span>
                </div>
                <div className="mt-3 rounded-full bg-[#222] py-2 text-center text-[7px] font-semibold text-white sm:mt-5 sm:py-2.5 sm:text-[9px]">Check with Ava</div>
                <p className="mt-2 text-center text-[5px] text-neutral-400 sm:text-[7px]">Private by design</p>
                </div>
              ) : (
                <div className="px-3 pt-9 sm:px-4 sm:pt-11">
                <div className="flex items-center justify-between">
                  <span className="text-[8px] font-semibold sm:text-[10px]">Investigation</span>
                  <span className="rounded-full bg-[#f0efef] px-1.5 py-1 text-[6px] text-neutral-600 sm:px-2 sm:text-[8px]">Example check</span>
                </div>

                <div className="mt-3 rounded-xl border border-[#eadbc2] bg-[#fff8ed] p-2 sm:mt-5 sm:rounded-2xl sm:p-3">
                  <p className="text-[6px] font-semibold uppercase tracking-[0.08em] text-[#8a6331] sm:text-[8px]">Needs caution</p>
                  <p className="mt-1 text-[10px] font-semibold leading-tight sm:text-[14px]">This reward link looks suspicious</p>
                  <p className="mt-1 text-[6px] leading-snug text-neutral-600 sm:text-[8px]">Ava couldn’t verify the offer with an official source.</p>
                </div>

                <p className="mt-3 text-[7px] font-semibold sm:mt-4 sm:text-[9px]">What we checked</p>
                <div className="mt-1 space-y-1 sm:mt-2 sm:space-y-1.5">
                  <div className="flex items-center gap-1.5 rounded-lg bg-white px-1.5 py-1.5 text-[6px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] sm:text-[8px]">
                    <span className="text-[#0c7d53]">✓</span><span>Looked for an official offer</span>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-lg bg-white px-1.5 py-1.5 text-[6px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] sm:text-[8px]">
                    <span className="text-[#0c7d53]">✓</span><span>Reviewed the link and wording</span>
                  </div>
                </div>

                <div className="mt-3 rounded-xl bg-[#eef3f7] p-2 sm:mt-4 sm:rounded-2xl sm:p-3">
                  <p className="text-[7px] font-semibold sm:text-[9px]">What to do next</p>
                  <p className="mt-1 text-[6px] leading-snug text-neutral-600 sm:text-[8px]">Don’t enter personal details. Verify through the company’s official site.</p>
                </div>
                </div>
              )}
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
          src="/hero-cloud.webp"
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
            src="/hero-portal-art.webp"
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
