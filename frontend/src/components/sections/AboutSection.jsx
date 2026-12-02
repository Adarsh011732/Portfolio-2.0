import React from 'react';
import { usePortfolio } from '../../context/PortfolioContext';
import { 
  Quote, 
  Target, 
  BookOpen,
  Code2,
  Users 
} from 'lucide-react';

export default function AboutSection() {
  const { portfolio } = usePortfolio();
  const { personal, testimonials } = portfolio;

  return (
    <section id="about" className="py-24 px-6 md:px-10 max-w-7xl mx-auto w-full relative">
      
      {/* Section Header */}
      <div className="mb-16">
        <h2 className="font-display text-3xl md:text-5xl font-extrabold text-[var(--text-main)] mb-3 tracking-tight">
          About me
        </h2>
        <p className="font-sans text-sm md:text-base text-[var(--text-muted)] max-w-2xl leading-relaxed">
          I study Computer Science at KIET. Outside class, I build software and practice algorithms.
        </p>
      </div>

      {/* Bento Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 mb-16">
        
        {/* Pillar 1 */}
        <div className="md:col-span-4 glass-panel p-6 md:p-7 rounded-3xl border border-[var(--border-color)] flex flex-col justify-between hover:border-[var(--primary)]/50 transition-all">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--primary)]/10 flex items-center justify-center text-[var(--primary)] border border-[var(--primary)]/20">
              <BookOpen size={18} />
            </div>
            <h3 className="font-display text-lg font-bold text-[var(--text-main)]">
              What I’m learning
            </h3>
            <p className="font-sans text-xs md:text-sm text-[var(--text-muted)] leading-relaxed">
              I’m exploring how machine learning models fit into the software people use.
            </p>
          </div>
        </div>

        {/* Pillar 2 */}
        <div className="md:col-span-4 glass-panel p-6 md:p-7 rounded-3xl border border-[var(--border-color)] flex flex-col justify-between hover:border-[var(--primary)]/50 transition-all">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--primary)]/10 flex items-center justify-center text-[var(--primary)] border border-[var(--primary)]/20">
              <Code2 size={18} />
            </div>
            <h3 className="font-display text-lg font-bold text-[var(--text-main)]">
              What I build
            </h3>
            <p className="font-sans text-xs md:text-sm text-[var(--text-muted)] leading-relaxed">
              I build web apps end to end, from the interface to the API and database.
            </p>
          </div>
        </div>

        {/* Pillar 3 */}
        <div className="md:col-span-4 glass-panel p-6 md:p-7 rounded-3xl border border-[var(--border-color)] flex flex-col justify-between hover:border-[var(--primary)]/50 transition-all">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--primary)]/10 flex items-center justify-center text-[var(--primary)] border border-[var(--primary)]/20">
              <Target size={18} />
            </div>
            <h3 className="font-display text-lg font-bold text-[var(--text-main)]">
              How I practice
            </h3>
            <p className="font-sans text-xs md:text-sm text-[var(--text-muted)] leading-relaxed">
              I work through data structures and algorithm problems on LeetCode.
            </p>
          </div>
        </div>

      </div>

      {/* Target Roles for Student */}
      {personal.openToRoles && personal.openToRoles.length > 0 && (
        <div className="glass-panel p-6 md:p-8 rounded-3xl border border-[var(--border-color)] mb-16">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3.5 mb-5">
            <div>
              <h3 className="font-display text-lg md:text-xl font-bold text-[var(--text-main)]">
                Roles I’m interested in
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {personal.openToRoles.map((role, idx) => (
              <span
                key={idx}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface-high)] text-[var(--text-main)] text-xs font-sans font-medium border border-[var(--border-color)] hover:border-[var(--primary)] transition-colors"
              >
                {role}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Peer & Faculty Endorsements */}
      {testimonials && testimonials.length > 0 && (
        <div>
          <h3 className="font-caps text-xs tracking-wider text-[var(--text-dim)] uppercase mb-5 flex items-center gap-2 font-semibold">
            <Users size={15} className="text-[var(--primary)]" />
            Mentor & Teammate Reviews
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {testimonials.map((item, idx) => (
              <div
                key={idx}
                className="glass-panel p-6 rounded-3xl border border-[var(--border-color)] relative flex flex-col justify-between hover:border-[var(--primary)]/40 transition-all"
              >
                <Quote size={20} className="text-[var(--primary)]/30 mb-2.5" />
                <p className="font-sans text-xs md:text-sm text-[var(--text-muted)] italic leading-relaxed mb-4">
                  "{item.quote}"
                </p>

                <div className="flex items-center gap-3 pt-3 border-t border-[var(--border-color)]">
                  {item.avatar && (
                    <img
                      src={item.avatar}
                      alt={item.author}
                      className="w-9 h-9 rounded-full object-cover border border-[var(--primary)]/30"
                    />
                  )}
                  <div>
                    <h4 className="font-sans text-xs font-bold text-[var(--text-main)]">
                      {item.author}
                    </h4>
                    <span className="text-[10px] text-[var(--text-dim)] font-mono">
                      {item.role}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
