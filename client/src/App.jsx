import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import Layout from './components/Layout.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import HowToPlay from './pages/HowToPlay.jsx';
import Players from './pages/Players.jsx';
import Squads from './pages/Squads.jsx';
import Setup from './pages/Setup.jsx';
import JoinRoom from './pages/JoinRoom.jsx';
import Lobby from './pages/Lobby.jsx';
import Auction from './pages/Auction.jsx';
import Results from './pages/Results.jsx';
import History from './pages/History.jsx';
import Profile from './pages/Profile.jsx';
import Admin from './pages/Admin.jsx';
import NotFound from './pages/NotFound.jsx';

const Page = ({ children }) => (
  <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
    {children}
  </motion.div>
);

export default function App() {
  const location = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);
  const fullBleed = location.pathname.startsWith('/auction/');
  return (
    <Layout fullBleed={fullBleed}>
      {/* No exit animation: waiting for it kept the finished auction on screen instead of its results */}
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Page><Home /></Page>} />
          <Route path="/login" element={<Page><Login /></Page>} />
          <Route path="/how-to-play" element={<Page><HowToPlay /></Page>} />
          <Route path="/players" element={<Page><Players /></Page>} />
          <Route path="/squads" element={<Page><Squads /></Page>} />
          <Route path="/new" element={<RequireAuth><Page><Setup /></Page></RequireAuth>} />
          <Route path="/join" element={<RequireAuth><Page><JoinRoom /></Page></RequireAuth>} />
          <Route path="/room/:code" element={<RequireAuth><Page><Lobby /></Page></RequireAuth>} />
          <Route path="/auction/:id" element={<RequireAuth><Page><Auction /></Page></RequireAuth>} />
          <Route path="/results/:id" element={<RequireAuth><Page><Results /></Page></RequireAuth>} />
          <Route path="/history" element={<RequireAuth><Page><History /></Page></RequireAuth>} />
          <Route path="/profile" element={<RequireAuth><Page><Profile /></Page></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth admin><Page><Admin /></Page></RequireAuth>} />
          <Route path="/home" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Page><NotFound /></Page>} />
        </Routes>
    </Layout>
  );
}
