import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './styles/base.css';
import { Design } from './pages/Design';
import { Run } from './pages/Run';
import { Play } from './pages/Play';
import { Home } from './pages/Home';

function App() {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const on = () => setRoute(location.hash);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  if (route === '#/design') return <Design />;
  if (route.startsWith('#/demo')) return <Run demo key={route} />;
  if (route.startsWith('#/keys')) return <Run key={route} />;
  if (route.startsWith('#/play')) return <Play key={route} />;
  return <Home />;
}

render(<App />, document.getElementById('app')!);
