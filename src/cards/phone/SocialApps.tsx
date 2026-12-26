import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Star } from 'lucide-react';
import type { PortfolioConfig, SocialLink } from '../../config/schema';
import { socialEmbedUrl, socialKind, socialUsername, type PhoneApp } from './phoneHome';

export const EXTERNAL = { target: '_blank', rel: 'noopener noreferrer' } as const;

interface SocialAppProps {
  config: PortfolioConfig;
  social: SocialLink;
  app: PhoneApp;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((word) => word[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function OpenLink({ social, app }: { social: SocialLink; app: PhoneApp }) {
  return (
    <a className="pos-button pos-follow" href={social.url} {...EXTERNAL}>
      Open in {app.label} <ArrowUpRight aria-hidden="true" />
    </a>
  );
}

/** A page of the real service. Sandboxed so its links open a new tab, never replace the portfolio. */
function ServiceFrame({ src, app }: { src: string; app: PhoneApp }) {
  const [isLoaded, setIsLoaded] = useState(false);
  return (
    <div className="pos-embed" data-app={app.id}>
      {/* Behind the frame: only seen while it loads, or if the visitor's browser blocks it */}
      <p>{isLoaded ? `${app.label} is blocked in this browser. Use the button instead.` : `Loading ${app.label}`}</p>
      <iframe
        src={src}
        title={`${app.label} content`}
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setIsLoaded(true)}
      />
    </div>
  );
}

/** Profile drawn from the config, for services that can't be shown live (X) or have no handle yet. */
function ConfigProfile({ config, social, app }: SocialAppProps) {
  const embedUrl = socialEmbedUrl(social);
  return (
    <div className="pos-page pos-social">
      <div
        className="pos-banner"
        style={{ background: `linear-gradient(110deg, ${app.colors[0]}, ${app.colors[1]})` }}
      />
      <div className="pos-profile-head">
        <span className="pos-avatar" aria-hidden="true">
          {initials(config.site.name)}
        </span>
        <OpenLink social={social} app={app} />
      </div>
      <h1>{config.site.name}</h1>
      <p className="pos-lead">{social.handle}</p>
      <p className="pos-bio">{config.site.bio}</p>
      {embedUrl && <ServiceFrame src={embedUrl} app={app} />}
      {import.meta.env.DEV && !socialUsername(social.url) && (
        <p className="pos-note">Placeholder: put your {app.label} link in portfolio.config.ts.</p>
      )}
    </div>
  );
}

interface GithubUser {
  avatar_url: string;
  name: string | null;
  login: string;
  bio: string | null;
  followers: number;
  following: number;
  public_repos: number;
}

interface GithubRepo {
  id: number;
  name: string;
  description: string | null;
  html_url: string;
  language: string | null;
  stargazers_count: number;
  fork: boolean;
}

interface GithubProfile {
  user: GithubUser;
  repos: GithubRepo[];
}

/** Kept between openings: GitHub allows each visitor 60 requests an hour. */
const githubCache = new Map<string, Promise<GithubProfile>>();

function loadGithub(username: string): Promise<GithubProfile> {
  const cached = githubCache.get(username);
  if (cached) return cached;
  const get = async (path: string) => {
    const response = await fetch(`https://api.github.com/users/${username}${path}`);
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    return response.json();
  };
  const request = Promise.all([get(''), get('/repos?sort=pushed&per_page=12')]).then(
    ([user, repos]: [GithubUser, GithubRepo[]]) => ({
      user,
      repos: repos.filter((r) => !r.fork).slice(0, 4),
    })
  );
  githubCache.set(username, request);
  request.catch(() => githubCache.delete(username));
  return request;
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

function GithubApp(props: SocialAppProps & { username: string }) {
  const { social, app, username } = props;
  const [profile, setProfile] = useState<GithubProfile | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  useEffect(() => {
    let isCurrent = true;
    loadGithub(username).then(
      (loaded) => isCurrent && setProfile(loaded),
      () => isCurrent && setHasFailed(true)
    );
    return () => {
      isCurrent = false;
    };
  }, [username]);

  // Offline or over the hourly limit: the profile from the config still works
  if (hasFailed) return <ConfigProfile {...props} />;
  if (!profile) {
    return (
      <div className="pos-page pos-social">
        <p className="pos-lead" role="status">
          Loading GitHub
        </p>
      </div>
    );
  }
  const { user, repos } = profile;
  return (
    <div className="pos-page pos-social pos-github">
      <div className="pos-github-head">
        <img src={user.avatar_url} alt="" width={84} height={84} />
        <div>
          <h1>{user.name ?? user.login}</h1>
          <p className="pos-lead">{user.login}</p>
        </div>
      </div>
      {user.bio && <p className="pos-bio">{user.bio}</p>}
      <p className="pos-stats">
        <span>
          <strong>{compact.format(user.followers)}</strong> followers
        </span>
        <span>
          <strong>{compact.format(user.following)}</strong> following
        </span>
        <span>
          <strong>{compact.format(user.public_repos)}</strong> repos
        </span>
      </p>
      <OpenLink social={social} app={app} />
      {repos.length > 0 && <h2>Recently updated</h2>}
      {repos.map((repo) => (
        <a key={repo.id} className="pos-repo" href={repo.html_url} {...EXTERNAL}>
          <strong>{repo.name}</strong>
          {repo.description && <span className="pos-repo-about">{repo.description}</span>}
          <span className="pos-lead">
            {repo.language}
            {repo.stargazers_count > 0 && (
              <>
                <Star aria-label="Stars" /> {compact.format(repo.stargazers_count)}
              </>
            )}
          </span>
        </a>
      ))}
    </div>
  );
}

/** A social app opens straight onto his profile: the live one wherever the service allows it. */
export function SocialApp(props: SocialAppProps) {
  const { social, app } = props;
  const kind = socialKind(social.url);
  const username = socialUsername(social.url);
  if (kind === 'github' && username) return <GithubApp {...props} username={username} />;

  const embedUrl = socialEmbedUrl(social);
  if (embedUrl && (kind === 'instagram' || kind === 'tiktok')) {
    return (
      <div className="pos-page pos-social pos-live">
        <ServiceFrame src={embedUrl} app={app} />
        <OpenLink social={social} app={app} />
      </div>
    );
  }
  return <ConfigProfile {...props} />;
}
