import { useUi } from './store/ui';
import { Hero } from './ui/hero/Hero';
import { FinalCta } from './ui/story/FinalCta';
import { Footer } from './ui/story/Footer';
import { Kitchens } from './ui/story/Kitchens';
import { Managers } from './ui/story/Managers';
import { Nav } from './ui/story/Nav';
import { Numbers } from './ui/story/Numbers';
import { OrderOnline } from './ui/story/OrderOnline';
import { CursorGlow, ScrollProgress } from './ui/story/ScrollFx';
import { Split } from './ui/story/Split';
import { Story } from './ui/story/Story';

export default function App() {
  // The 3D view is a full-screen layer: nothing under it takes focus or is read out meanwhile.
  const under = useUi((s) => s.explore && !s.sceneFailed);
  return (
    <>
      <a href="#order" inert={under} className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>
      <ScrollProgress />
      <CursorGlow />
      <div inert={under}>
        <Nav />
      </div>
      <main>
        <Hero />
        <div inert={under}>
        <OrderOnline />
        <Story />
        <Split />
        <Kitchens />
        <Managers />
        <Numbers />
        <FinalCta />
        </div>
      </main>
      <div inert={under}>
        <Footer />
      </div>
    </>
  );
}
