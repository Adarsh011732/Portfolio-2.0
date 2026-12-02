import { ArrowDown, ArrowUpRight, Code2, Mail, Upload } from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { initialPortfolioData } from '../../data/initialPortfolio';
import { lazy, Suspense } from 'react';
import { Github, Linkedin, Terminal } from '../common/Icons';

const ThreePrism = lazy(() => import('../canvas/ThreePrism'));

const previousDefaultCopy = {
  title: 'Computer Science & AI Student Developer',
  headline: 'TURNING IDEAS INTO REAL-WORLD CODE & INTELLIGENT SYSTEMS',
  bio: 'Computer Science undergraduate at KIET Group of Institutions with a focus on artificial intelligence, machine learning, and modern full-stack development. Active problem solver on LeetCode and Codolio, building real-world AI projects and seeking impactful software engineering internships.',
  status: 'Actively Seeking Software Engineering Internships (2025/2026)',
};

export default function HeroSection() {
  const { 
    portfolio, 
    isOwnerMode, 
    setIsGitHubModalOpen, 
    setIsResumeModalOpen, 
  } = usePortfolio();
  const { personal, projects, socials } = portfolio;
  const defaults = initialPortfolioData.personal;

  const title = personal.title === previousDefaultCopy.title ? defaults.title : personal.title || defaults.title;
  const bio = personal.bio === previousDefaultCopy.bio ? defaults.bio : personal.bio || defaults.bio;
  const status = personal.status === previousDefaultCopy.status ? defaults.status : personal.status || defaults.status;
  const headline = personal.headline === previousDefaultCopy.headline ? '' : personal.headline;
  const showProjectsLink = projects.length > 0 || isOwnerMode || !socials.github;

  return (
    <section id="hero" className="mx-auto w-full max-w-7xl px-6 pb-12 pt-28 md:px-10 md:pb-16 md:pt-36">
      <div className="grid items-center gap-10 md:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div className="min-w-0">
          <p className="mb-4 text-sm font-medium text-[var(--text-muted)]">{title}</p>
          <h1 className="font-display text-5xl font-extrabold leading-[1.03] text-[var(--text-main)] sm:text-6xl lg:text-8xl">
            {personal.name}
          </h1>
          {headline && (
            <p className="mt-5 max-w-xl text-lg font-semibold leading-snug text-[var(--text-main)]">
              {headline}
            </p>
          )}
          <p className="mt-5 max-w-md text-base leading-relaxed text-[var(--text-muted)] md:text-lg">
            {bio}
          </p>
          {personal.statusAvailable !== false && (
            <p className="mt-3 text-sm text-[var(--text-dim)]">{status}</p>
          )}

          <div className="mt-7 flex flex-wrap items-center gap-3">
            {showProjectsLink ? (
              <a href="#projects" className="btn-primary">
                View projects <ArrowDown size={15} aria-hidden="true" />
              </a>
            ) : (
              <a href={socials.github} target="_blank" rel="noopener noreferrer" className="btn-primary">
                View GitHub <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            )}
            <a href="#contact" className="btn-secondary">Contact</a>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {socials.github && (
              <a href={socials.github} target="_blank" rel="noopener noreferrer" className="btn-icon" aria-label="GitHub">
                <Github size={16} />
              </a>
            )}
            {socials.linkedin && (
              <a href={socials.linkedin} target="_blank" rel="noopener noreferrer" className="btn-icon" aria-label="LinkedIn">
                <Linkedin size={16} />
              </a>
            )}
            {socials.codolio && (
              <a href={socials.codolio} target="_blank" rel="noopener noreferrer" className="btn-icon" aria-label="Codolio">
                <Code2 size={16} />
              </a>
            )}
            {socials.leetcode && (
              <a href={socials.leetcode} target="_blank" rel="noopener noreferrer" className="btn-icon" aria-label="LeetCode">
                <Terminal size={16} />
              </a>
            )}
            {socials.email && (
              <a href={socials.email} className="btn-icon" aria-label="Email">
                <Mail size={16} />
              </a>
            )}
          </div>

          {isOwnerMode && (
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => setIsGitHubModalOpen(true)} className="btn-secondary">
                <Github size={14} /> Sync GitHub
              </button>
              <button type="button" onClick={() => setIsResumeModalOpen(true)} className="btn-secondary">
                <Upload size={14} /> Upload résumé
              </button>
            </div>
          )}
        </div>

        <div
          aria-hidden="true"
          className="hero-art relative hidden min-h-[23rem] overflow-hidden rounded-3xl border border-[var(--border-color)] md:block lg:min-h-[27rem]"
        >
          <div className="absolute inset-0 opacity-75">
            <Suspense fallback={null}>
              <ThreePrism />
            </Suspense>
          </div>
        </div>
      </div>
    </section>
  );
}
