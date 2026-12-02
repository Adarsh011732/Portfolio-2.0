import { lazy, Suspense } from 'react';
import { PortfolioProvider, usePortfolio } from './context/PortfolioContext';
import Toast from './components/common/Toast';
import Navbar from './components/layout/Navbar';
import HeroSection from './components/sections/HeroSection';
import CodingStatsSection from './components/sections/CodingStatsSection';
import ProjectsSection from './components/sections/ProjectsSection';
import SkillsSection from './components/sections/SkillsSection';
import EducationSection from './components/sections/EducationSection';
import AboutSection from './components/sections/AboutSection';
import ContactSection from './components/sections/ContactSection';
import Footer from './components/layout/Footer';

// Modals
import ProjectModal from './components/sections/ProjectModal';
import AdminPortalModal from './components/admin/AdminPortalModal';
import AddProjectModal from './components/admin/AddProjectModal';
import GitHubSyncModal from './components/admin/GitHubSyncModal';
import LeetCodeSyncModal from './components/admin/LeetCodeSyncModal';
import CodolioSyncModal from './components/admin/CodolioSyncModal';
import CodingPlatformsModal from './components/admin/CodingPlatformsModal';
import CertificateModal from './components/admin/CertificateModal';
import OwnerAuthModal from './components/admin/OwnerAuthModal';

const ResumeUploadModal = lazy(() => import('./components/ai/ResumeUploadModal'));

function PortfolioApp() {
  const { isResumeModalOpen } = usePortfolio();
  return (
    <div className="relative min-h-screen flex flex-col bg-transparent text-[var(--text-main)] overflow-x-hidden selection:bg-[var(--primary)]/30 selection:text-[var(--primary)]">
      {/* Top Navbar */}
      <Navbar />

      {/* Main Sections */}
      <main className="flex-grow relative z-10">
        <HeroSection />
        <ProjectsSection />
        <CodingStatsSection />
        <SkillsSection />
        <EducationSection />
        <AboutSection />
        <ContactSection />
      </main>

      {/* Footer */}
      <div className="relative z-10">
        <Footer />
      </div>

      {/* Dedicated Standalone Modals */}
      <ProjectModal />
      {isResumeModalOpen && (
        <Suspense fallback={null}>
          <ResumeUploadModal />
        </Suspense>
      )}
      <AdminPortalModal />
      <AddProjectModal />
      <GitHubSyncModal />
      <LeetCodeSyncModal />
      <CodolioSyncModal />
      <CodingPlatformsModal />
      <CertificateModal />
      <OwnerAuthModal />

      {/* Toast Notifications */}
      <Toast />
    </div>
  );
}

export default function App() {
  return (
    <PortfolioProvider>
      <PortfolioApp />
    </PortfolioProvider>
  );
}
