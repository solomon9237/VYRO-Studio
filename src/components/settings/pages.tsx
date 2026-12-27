import type { ReactNode } from 'react';
import { useStore } from '../../store/createStore.ts';
import { Button } from '../ui/controls.tsx';
import { install, isInstalled } from './install.ts';

export const ISSUES = 'https://github.com/solomon9237/VYRO-Studio/issues';

const Outside = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="text-gold underline underline-offset-2 hover:text-glow">{children}</a>
);

const Reading = ({ children }: { children: ReactNode }) => <div className="space-y-4 px-5 pt-2 pb-8 text-sm leading-relaxed">{children}</div>;

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-base font-medium">{title}</h3>
      <div className="space-y-2 text-dim">{children}</div>
    </section>
  );
}

const HELP: [question: string, answer: string][] = [
  ['How do I start a video?', 'Tap New video on the Edit screen and choose your clips. They go on the timeline in the order you chose them.'],
  ['How do I cut a clip?', 'Slide the timeline until the white line is where you want the cut. Tap the clip, then Split. To remove a part, tap it and then Delete. To shorten a clip, tap it and drag its gold ends.'],
  ['How do I change the shape for TikTok or YouTube?', 'Open the project and tap Canvas. 9:16 suits TikTok, Reels and Shorts. 16:9 suits YouTube.'],
  ['How do I save the video to my phone?', 'Tap Export, then Export video. When it is done, tap Download video. On an iPhone it goes to the Files app, and Share lets you save it to Photos.'],
  ['Export is slow or stops', 'Keep the page open and the screen on. Close other tabs, and try 720p. Long videos need a lot of memory.'],
  ['Export does not work in my browser', 'Making a video needs Chrome, Edge or Safari on an iPhone with iOS 16.4 or later. Update the browser and try again.'],
  ['My project is gone', 'Projects are kept in the browser where you made them. Another browser, a private window or another phone will not have them. Clearing the browser’s site data deletes them, so back up important work from the Library.'],
  ['How do I move a project to another device?', 'In the Library, tap the box icon on the project to back it up. Send the file to the other device, then choose Restore a backup there.'],
  ['Auto captions got words wrong', 'Tap a caption in the list to correct it. A clear voice without music gives the best result. Choose More accurate if you used Faster.'],
  ['There is no sound', 'Check that the clip’s Volume is above zero, and that Sound off is not showing beside the timeline.'],
];

export function HelpPage() {
  return (
    <div className="px-5 pt-1 pb-8">
      {HELP.map(([question, answer]) => (
        <details key={question} className="group border-b border-line">
          <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
            {question}
            <span aria-hidden className="text-lg text-dim transition-transform group-open:rotate-45">+</span>
          </summary>
          <p className="pb-4 text-sm leading-relaxed text-dim">{answer}</p>
        </details>
      ))}
      <p className="pt-5 text-sm leading-relaxed text-dim">Something else? <Outside href={ISSUES}>Report a problem or suggest something</Outside>. That page is public and needs a free GitHub account.</p>
    </div>
  );
}

export function TrustPage() {
  return (
    <Reading>
      <Part title="Your videos stay with you">
        <p>Editing, effects, captions and export all happen on this device. Your videos, photos, recordings and projects are not uploaded, and nobody running VYRO Studio can see them.</p>
      </Part>
      <Part title="What is kept, and where">
        <p>Projects, their files, your settings and the speech model are kept in this browser. You can delete projects in the Library and the rest under Clear cache. Clearing this site’s data in your browser removes everything.</p>
        <p>If accounts are switched on and you create one, your name, email address and password are kept by <Outside href="https://supabase.com/privacy">Supabase</Outside>, the service that handles logging in. If you log in with Google, Google tells Supabase your name, email address and profile picture address, and VYRO Studio never sees your Google password. Your videos are not part of your account.</p>
      </Part>
      <Part title="What the app connects to">
        <p>GitHub, which hosts this app. Hugging Face and jsDelivr, only when you first use Auto captions, to download the speech model and its engine. Supabase, for accounts, and Google if you log in with it. Like any website, each can see your internet address when it is contacted.</p>
      </Part>
      <Part title="Camera and microphone">
        <p>These are used only when you choose to film or record, and your browser asks you first.</p>
      </Part>
      <Part title="No adverts or tracking">
        <p>VYRO Studio has no adverts, no analytics and no tracking cookies.</p>
      </Part>
      <Part title="Check for yourself">
        <p>The code is open to read on <Outside href="https://github.com/solomon9237/VYRO-Studio">GitHub</Outside>. If you find a security problem, please <Outside href={ISSUES}>report it</Outside>.</p>
      </Part>
    </Reading>
  );
}

export function TermsPage() {
  return (
    <Reading>
      <p className="text-dim">Last changed 27 December 2026. Using VYRO Studio means you agree to these terms.</p>
      <Part title="Using the app">
        <p>VYRO Studio is free. You may use it for personal and paid work.</p>
      </Part>
      <Part title="Your work is yours">
        <p>You keep all rights to what you make. VYRO Studio claims none, and does not receive a copy.</p>
      </Part>
      <Part title="Use only what you may use">
        <p>You are responsible for having the right to use the videos, music, pictures and voices in your work, and for asking the people who appear in it.</p>
        <p>Do not use the app to break the law, or to make content that sexualises children, deceives people about who is speaking, or harasses anyone.</p>
      </Part>
      <Part title="Keep your own copies">
        <p>Projects are kept only in your browser and can be lost if its data is cleared, the device fails or something goes wrong. Back up work that matters.</p>
      </Part>
      <Part title="No guarantee">
        <p>The app is provided as it is. It may have faults, change or stop. As far as the law allows, its makers are not responsible for lost work or other losses from using it. Nothing here removes rights that the law gives you.</p>
      </Part>
      <Part title="Privacy">
        <p>The Trust Center says what is kept, where it is kept and what the app connects to. It is part of these terms.</p>
      </Part>
      <Part title="Changes">
        <p>If these terms change, the new ones appear here with a new date.</p>
      </Part>
    </Reading>
  );
}

export function InstallPage() {
  const offer = useStore(install, (state) => state.offer);
  const isApple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  if (isInstalled()) return <Reading><p>VYRO Studio is already on your Home Screen, and you are using it from there.</p></Reading>;
  return (
    <Reading>
      <p>Opens VYRO Studio from its own icon and fills the screen, like an app.</p>
      {offer ? <Button primary onClick={() => void offer.prompt().then(() => install.set({ offer: null }))}>Add to Home Screen</Button> : (
        <ol className="list-decimal space-y-2 pl-5 text-dim marker:text-gold">
          {isApple ? (
            <>
              <li>Tap Share, the square with an arrow.</li>
              <li>Scroll down and tap Add to Home Screen.</li>
              <li>Tap Add.</li>
            </>
          ) : (
            <>
              <li>Open your browser’s menu, the three dots.</li>
              <li>Tap Add to Home screen or Install app.</li>
              <li>Tap Install.</li>
            </>
          )}
        </ol>
      )}
      {isApple && <p className="rounded-lg bg-raised px-3.5 py-3"><span className="text-gold">Before you do this on an iPhone:</span> the Home Screen app keeps its own projects, separate from the browser. Back up your projects from the Library first, then restore them in the app.</p>}
    </Reading>
  );
}
