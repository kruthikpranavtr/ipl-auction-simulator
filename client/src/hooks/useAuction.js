import { useCallback, useEffect, useRef, useState } from 'react';
import { emitAck, getSocket } from '../lib/socket.js';

/**
 * Subscribes to a server-authoritative auction over Socket.IO.
 * Re-joins automatically after reconnects so the client always receives the latest state.
 */
export function useAuction(auctionId) {
  const [meta, setMeta] = useState(null);
  const [state, setState] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [myTeamId, setMyTeamId] = useState(null);
  const [isHost, setIsHost] = useState(false);
  const [online, setOnline] = useState([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [event, setEvent] = useState(null);
  const offset = useRef(0);
  const catalogRef = useRef(null);

  const applyState = useCallback((s) => {
    if (!s) return;
    offset.current = s.serverNow - Date.now();
    setState((prev) => (prev && prev.version > s.version && prev.auction?.id === s.auction?.id ? prev : s));
  }, []);

  const join = useCallback(async () => {
    const r = await emitAck('auction:join', { auctionId });
    if (!r.ok) {
      setError(r.message || 'Could not join auction');
      return;
    }
    setError('');
    setMeta({ ...r.meta, team: r.team, kept: r.kept });
    setMyTeamId(r.myTeamId);
    setIsHost(r.isHost);
    setOnline(r.online || []);
    if (r.catalog) {
      catalogRef.current = r.catalog;
      setCatalog(r.catalog);
    }
    if (r.state) {
      // authoritative snapshot on (re)join: replace whatever we had, even if its version is lower
      offset.current = r.state.serverNow - Date.now();
      setState(r.state);
    }
  }, [auctionId]);

  useEffect(() => {
    const socket = getSocket();
    const onConnect = () => {
      setConnected(true);
      join();
    };
    const onDisconnect = () => setConnected(false);
    const onConnectError = (e) => setError(e.message === 'UNAUTHORIZED' ? 'Your session expired — please sign in again.' : 'Connection problem — retrying…');
    const onState = (s) => {
      if (s.auction?.id !== auctionId) return;
      if (!catalogRef.current) join(); // auction just started: fetch the player catalog
      applyState(s);
    };
    const onEvent = (e) => setEvent({ ...e, key: `${e.type}-${e.at}-${Math.random()}` });
    const onRetention = (x) => x.auctionId === auctionId && setMeta((m) => m && { ...m, retention: x.retention });
    const onPresence = (p) => setOnline(p.online || []);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('auction:state', onState);
    socket.on('auction:event', onEvent);
    socket.on('auction:presence', onPresence);
    socket.on('auction:retention', onRetention);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('auction:state', onState);
      socket.off('auction:event', onEvent);
      socket.off('auction:presence', onPresence);
      socket.off('auction:retention', onRetention);
      socket.emit('auction:leave', { auctionId });
    };
  }, [auctionId, join, applyState]);

  const bid = useCallback((amount) => emitAck('auction:bid', { auctionId, amount }), [auctionId]);
  const retain = useCallback((playerIds) => emitAck('auction:retain', { auctionId, playerIds }), [auctionId]);
  const rtm = useCallback((answer) => emitAck('auction:rtm', { auctionId, ...answer }), [auctionId]);
  const control = useCallback((action, extra = {}) => emitAck('auction:control', { auctionId, action, ...extra }), [auctionId]);
  const serverNow = useCallback(() => Date.now() + offset.current, []);

  return { meta, state, catalog, myTeamId, isHost, online, connected, error, event, bid, retain, rtm, control, serverNow };
}

/** Re-render on an interval; returns the current timestamp. */
export function useTicker(ms = 100) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
