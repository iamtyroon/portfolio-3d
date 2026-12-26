import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Lock,
  Volume2,
} from 'lucide-react';
import type { PortfolioConfig, SocialLink } from '../../config/schema';
import { usePortfolioStore } from '../../core/store';
import { Wallpaper } from './PhoneOS';
import { EXTERNAL, SocialApp } from './SocialApps';
import { photos } from './photos';
import { WALLPAPERS, socialKind, type PhoneApp, type WallpaperId } from './phoneHome';

interface AppProps {
  config: PortfolioConfig;
}

interface SocialProps extends AppProps {
  social: SocialLink;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (status === 'idle') return;
    const timer = window.setTimeout(() => setStatus('idle'), 1800);
    return () => window.clearTimeout(timer);
  }, [status]);

  const copy = () => {
    navigator.clipboard.writeText(value).then(
      () => setStatus('copied'),
      () => setStatus('failed')
    );
  };
  const text = { idle: label, copied: 'Copied', failed: "Couldn't copy" }[status];
  return (
    <button type="button" className="pos-button" onClick={copy} aria-live="polite">
      {status === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {text}
    </button>
  );
}

function WebsiteApp({ config, social }: SocialProps) {
  return (
    <div className="pos-browser">
      <div className="pos-address">
        <span>
          <Lock aria-hidden="true" /> {social.handle}
        </span>
        <CopyButton value={social.url} label="Copy link" />
      </div>
      <div className="pos-site">
        <h1>{config.site.name}</h1>
        <p className="pos-lead">{config.site.title}</p>
        <p>{config.site.bio}</p>
        <a className="pos-button pos-primary" href={social.url} {...EXTERNAL}>
          Visit {social.handle} <ArrowUpRight aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

function MailApp({ social }: { social: SocialLink }) {
  const address = social.url.replace(/^mailto:/, '');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [isHandedOff, setIsHandedOff] = useState(false);
  const draft = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const gmailDraft = `to=${encodeURIComponent(address)}&${draft.replace('subject=', 'su=')}`;
    window.open(`https://mail.google.com/mail/?view=cm&fs=1&${gmailDraft}`, '_blank', 'noopener,noreferrer');
    setIsHandedOff(true);
  };
  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setIsHandedOff(false);
  };

  return (
    <form className="pos-page pos-mail" onSubmit={send}>
      <header>
        <h1>New message</h1>
        <button type="submit" className="pos-send" disabled={!body.trim()} aria-label="Send">
          <ArrowUp aria-hidden="true" />
        </button>
      </header>
      <div className="pos-field">
        <span>To</span>
        <span className="pos-chip">{address}</span>
        <CopyButton value={address} label="Copy" />
      </div>
      <label className="pos-field">
        <span>Subject</span>
        <input value={subject} onChange={(e) => edit(setSubject)(e.target.value)} />
      </label>
      <textarea
        aria-label="Message"
        placeholder="Write your message"
        value={body}
        onChange={(e) => edit(setBody)(e.target.value)}
      />
      <p role="status">{isHandedOff ? 'Draft opened in Gmail. Press send there to finish.' : ''}</p>
      <a className="pos-mail-other" href={`mailto:${address}?${draft}`}>
        Not on Gmail? Use your mail app
      </a>
    </form>
  );
}

/** Embeddable player for a Spotify playlist, album, artist, track or show link; null for others. */
function spotifyEmbedUrl(url: string): string | null {
  const match = /open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|artist|track|show|episode)\/(\w+)/i.exec(url);
  return match && `https://open.spotify.com/embed/${match[1]}/${match[2]}`;
}

function MusicApp({ social }: { social: SocialLink }) {
  const embedUrl = spotifyEmbedUrl(social.url);
  return (
    <div className="pos-page pos-music">
      <h1>Music</h1>
      <p className="pos-lead">What I have on repeat.</p>
      {embedUrl ? (
        <iframe
          src={embedUrl}
          title="Spotify player"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        />
      ) : (
        <div className="pos-record" aria-hidden="true">
          <span />
        </div>
      )}
      <a className="pos-button pos-spotify" href={social.url} {...EXTERNAL}>
        Open in Spotify <ArrowUpRight aria-hidden="true" />
      </a>
      <p className="pos-lead pos-center">{social.handle}</p>
    </div>
  );
}

function PhotosApp() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /** Photo to hand focus back to in the grid once the viewer is gone. */
  const lastViewed = useRef<number | null>(null);
  const isViewing = openIndex !== null;

  useEffect(() => {
    if (isViewing) closeRef.current?.focus({ preventScroll: true });
    else if (lastViewed.current !== null) thumbRefs.current[lastViewed.current]?.focus();
  }, [isViewing]);

  const close = () => {
    lastViewed.current = openIndex;
    setOpenIndex(null);
  };
  const step = (by: number) =>
    setOpenIndex((i) => (i === null ? i : (i + by + photos.length) % photos.length));
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Escape') {
      // Back to the grid, not out of the app
      e.stopPropagation();
      e.nativeEvent.stopPropagation();
      close();
    }
  };

  if (photos.length === 0) {
    return (
      <div className="pos-page pos-empty">
        <h1>Photos</h1>
        <p className="pos-lead">
          {import.meta.env.DEV ? 'Drop image files into src/photos and they show up here.' : 'New photos coming soon.'}
        </p>
      </div>
    );
  }
  return (
    <>
      <div className="pos-page pos-photos" inert={isViewing}>
        <h1>Photos</h1>
        <div className="pos-photo-grid">
          {photos.map((src, i) => (
            <button
              key={src}
              ref={(el) => {
                thumbRefs.current[i] = el;
              }}
              type="button"
              aria-label={`Open photo ${i + 1} of ${photos.length}`}
              onClick={() => setOpenIndex(i)}
            >
              <img src={src} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      </div>
      {isViewing && (
        <div className="pos-viewer" onKeyDown={onKeyDown}>
          <img key={openIndex} src={photos[openIndex]} alt={`Photo ${openIndex + 1} of ${photos.length}`} />
          <button ref={closeRef} type="button" className="pos-viewer-close" onClick={close}>
            <ChevronLeft aria-hidden="true" /> Photos
          </button>
          {photos.length > 1 && (
            <div className="pos-viewer-nav">
              <button type="button" aria-label="Previous photo" onClick={() => step(-1)}>
                <ChevronLeft aria-hidden="true" />
              </button>
              <span>
                {openIndex + 1} of {photos.length}
              </span>
              <button type="button" aria-label="Next photo" onClick={() => step(1)}>
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function SettingsApp() {
  const wallpaper = usePortfolioStore((s) => s.phoneWallpaper);
  const setWallpaper = usePortfolioStore((s) => s.setPhoneWallpaper);
  const isMuted = usePortfolioStore((s) => s.soundMuted);
  const toggleSound = usePortfolioStore((s) => s.toggleSound);
  return (
    <div className="pos-page pos-settings">
      <h1>Settings</h1>
      <h2>Wallpaper</h2>
      <div className="pos-wallpapers" role="group" aria-label="Wallpaper">
        {(Object.keys(WALLPAPERS) as WallpaperId[]).map((id) => (
          <button key={id} type="button" aria-pressed={id === wallpaper} onClick={() => setWallpaper(id)}>
            <Wallpaper id={id} />
            <span>{WALLPAPERS[id].label}</span>
          </button>
        ))}
      </div>
      <h2>Sound</h2>
      <div className="pos-group">
        <button type="button" role="switch" aria-checked={!isMuted} onClick={toggleSound}>
          <Volume2 aria-hidden="true" />
          <span>Sound effects</span>
          <span className="pos-switch" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

interface ScreenProps {
  appId: string;
  apps: PhoneApp[];
}

export function PhoneAppScreen({ appId, apps }: ScreenProps) {
  const config = usePortfolioStore((s) => s.config);
  if (appId === 'photos') return <PhotosApp />;
  if (appId === 'settings') return <SettingsApp />;

  const social = config.socials.find((s) => s.id === appId);
  const app = apps.find((a) => a.id === appId);
  if (!social || !app) return null;
  const kind = socialKind(social.url);
  if (kind === 'music') return <MusicApp social={social} />;
  if (kind === 'web') return <WebsiteApp config={config} social={social} />;
  if (kind === 'mail') return <MailApp social={social} />;
  return <SocialApp config={config} social={social} app={app} />;
}
