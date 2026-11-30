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
  if (route === '#/demo') return <Run demo />;
  if (route === '#/keys') return <Run />;
  if (route === '#/play') return <Play />;
  return <Home />;
}

render(<App />, document.getElementById('app')!);
