import type { ReactNode } from 'react';
import light from '../../assets/home/light.webp';
import portrait from '../../assets/home/portrait.webp';
import sky from '../../assets/home/sky.webp';
import { Logo } from '../ui/Logo.tsx';

/** The top of the home screen: Alexander in front of a night sky, with the main buttons across the bottom. */
export function Hero({ children }: { children: ReactNode }) {
  return (
    <section className="relative isolate -mx-4 -mt-2 overflow-hidden px-4 pt-4 text-white md:mx-0 md:rounded-3xl md:px-6 md:pt-6">
      <img src={sky} alt="" className="absolute inset-0 -z-30 size-full object-cover" />
      <img src={light} alt="" className="glow-breath absolute top-[21px] left-[23px] -z-20 w-[235px] max-w-none md:top-[15px] md:left-[205px] md:w-[337px]" />
      <img src={portrait} alt="Alexander, who made VYRO Studio" className="absolute top-14 -right-17 -z-10 w-86 max-w-none mask-b-from-80% md:top-8 md:right-0 md:w-100" />
      {/* The sky clears into the white page behind the buttons. */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-28 bg-linear-to-t from-stage to-transparent" />
      <div className="flex items-center gap-2.5 md:invisible">
        <Logo size={32} />
        <p className="text-lg font-medium">VYRO Studio</p>
      </div>
      <div className="mt-47 mb-5 max-w-52 md:mt-44 md:max-w-72">
        <p className="text-sm text-white/85">Free, with no watermark</p>
        <h1 className="mt-1 text-2xl leading-tight font-bold text-balance md:text-3xl">Make your best video yet</h1>
      </div>
      {children}
    </section>
  );
}
