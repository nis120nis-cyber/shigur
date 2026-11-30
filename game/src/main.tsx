import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './styles/base.css';
import { Design } from './pages/Design';

function App() {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const on = () => setRoute(location.hash);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  if (route === '#/design' || route === '') return <Design />;
  return <Design />;
}

render(<App />, document.getElementById('app')!);
