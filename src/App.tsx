import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, Check, X, HelpCircle, Link2, ShieldCheck, Copy, Download, Printer, Loader2, AlertTriangle, ExternalLink, Wallet, Rocket, ChevronRight, RefreshCw, Stamp, Code2 } from 'lucide-react'
import { evaluateClaims, SAMPLE_FACTS, REAL_EXAMPLE_POOL, type ClaimInput, type ClaimResult, type ConfigFacts, type Verdict } from './lib/claims'
import { readLaunch } from './lib/dbc'
import { sealUrl, parseSealClaims, badgeSvg, sealEmbedHtml, sealEmbedMarkdown, prepareSealAttestation, signAndSendSealAttestation, verifySealAnchor, anchorTxUrl, isValidSignature, type PreparedSeal } from './lib/seal'
import { LAUNCH_DEFAULTS, validateLaunchInput, launchClaims, detectWallets, waitForWallets, prepareLaunch, signAndSendLaunch, type LaunchInput, type LaunchWallet, type PreparedLaunch } from './lib/launch'

type Screen = 'verify' | 'launch' | 'result' | 'receipt' | 'seal' | 'methodology'
const vc = (v: Verdict) => v === 'TRUE' ? '#668A73' : v === 'FALSE' ? '#C2543F' : '#87909D'
const VIcon = ({ v }: { v: Verdict }) => v === 'TRUE' ? <Check size={13} strokeWidth={3}/> : v === 'FALSE' ? <X size={13} strokeWidth={3}/> : <HelpCircle size={13} strokeWidth={2.5}/>
const fade = (d = 0) => ({ initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: .65, delay: d, ease: [0.22, 1, 0.36, 1] as any } })
const short = (a?: string) => a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '—'

function Shortfall({ r }: { r: ClaimResult }) {
  if (!r.bar) return null
  const { solidPct, claimedPct, solidLabel, shortLabel } = r.bar
  const falls = r.verdict === 'FALSE'
  return (
    <section aria-label="Liquidity claim shortfall" className="relative bg-[#EDEEF6]">
      <div className="max-w-[1180px] mx-auto px-6 lg:px-10 pt-5 pb-2 flex items-baseline justify-between gap-4">
        <p className="text-[11px] font-semibold tracking-[.18em] text-[#171D27]/55">“{r.claim.toUpperCase()}”</p>
        <p className="f-mono text-[11px] text-[#171D27]/45 hidden sm:block">claim → config</p>
      </div>
      <div className="relative h-[64px] lg:h-[72px]">
        <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: claimedPct / 100 }} transition={{ duration: 1.1, delay: .3, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 origin-left border-y-[1.5px] border-r-[3px] border-[#171D27]/70 bg-white/40" />
        <motion.div initial={{ width: 0 }} animate={{ width: `${solidPct}%` }} transition={{ duration: .55, delay: .55, ease: [0.65, 0, 0.35, 1] }}
          className="absolute left-0 top-0 bottom-0 bg-[#171D27] overflow-hidden">
          <span className="absolute inset-0 hidden md:grid place-items-center text-[#F3F0E8] text-[13px] font-bold tracking-[.08em] whitespace-nowrap">{solidLabel}</span>
        </motion.div>
        {falls && <motion.div {...fade(1.1)} className="absolute inset-y-0 flex items-center" style={{ left: `calc(${solidPct}% + 22px)` }}>
          <p className="leading-tight"><span className="block text-[17px] sm:text-[19px] lg:text-[22px] font-semibold text-[#C2543F]">{shortLabel}</span>
          <span className="block text-[12.5px] text-[#171D27]/55 mt-0.5">potentially withdrawable<span className="hidden sm:inline"> after graduation</span></span></p>
        </motion.div>}
        <motion.div {...fade(1.25)} className="absolute inset-y-0 flex items-center pr-4 lg:pr-6" style={{ left: `calc(${claimedPct}% - 76px)` }}>
          <span className="f-mono text-[11px] font-semibold tracking-[.14em] text-[#171D27]/70 text-right leading-tight">{claimedPct}%<span className="block font-normal text-[#171D27]/45">CLAIMED</span></span>
        </motion.div>
      </div>
      <div className="max-w-[1180px] mx-auto px-6 lg:px-10 pt-2 pb-4 flex justify-between text-[12px] text-[#171D27]/50">
        <span className="md:hidden font-semibold text-[#171D27]">{solidLabel.toLowerCase()}</span>
        <span className="hidden md:block">Solid is config. Outline is claim.</span><span>The empty space is the shortfall.</span>
      </div>
    </section>
  )
}

function ClaimRows({ results, detailed }: { results: ClaimResult[]; detailed?: boolean }) {
  return <div className="divide-y divide-[#171D27]/[.07]">{results.map(r => (
    <div key={r.id} className="py-3">
      <div className="flex items-center gap-5">
        <div className="w-[170px] sm:w-[240px] lg:w-[320px] font-medium text-[15px]">“{r.claim}”</div>
        <div className="flex-1 text-[13.5px] text-[#171D27]/55 hidden sm:block">{r.config}</div>
        <span className="ml-auto flex items-center gap-1.5 text-[12px] font-semibold tracking-[.12em]" style={{ color: vc(r.verdict) }}><VIcon v={r.verdict}/>{r.verdict}</span>
      </div>
      <p className="sm:hidden text-[13px] text-[#171D27]/55 mt-1">{r.config}</p>
      {detailed && <p className="text-[13px] text-[#171D27]/50 mt-1 max-w-[720px]">{r.why}</p>}
    </div>))}</div>
}

function ReceiptCard({ facts, results, detailed }: { facts: ConfigFacts; results: ClaimResult[]; detailed?: boolean }) {
  const live = facts.source === 'live'
  return (
    <div className="rounded-[18px] bg-white shadow-[0_50px_110px_-40px_rgba(23,29,39,.40),0_12px_32px_-12px_rgba(23,29,39,.16)] border border-[#171D27]/[.06] overflow-hidden grid grid-cols-1 lg:grid-cols-[260px_1fr]">
      <aside className="bg-[#171D27] text-white p-6">
        <div>
          <div className="flex items-center justify-between gap-3">
            <img src="/meteora-logo-on-dark.svg" alt="Meteora" className="h-7 object-contain"/>
            <span className="text-[10px] tracking-[.14em] bg-white/10 rounded-full px-2.5 py-1 text-white/70">{live ? 'LIVE READ' : 'SAMPLE'}</span>
          </div>
          <div className="mt-4 text-[11px] text-white/45 tracking-[.14em]">TOKEN</div>
          <div className="font-semibold text-[17px] leading-snug break-words">
            {live ? (facts.tokenName || short(facts.baseMint)) : '$SAMPLE'}
            {live && facts.tokenSymbol && <span className="text-[#B79B68] font-medium"> ${facts.tokenSymbol}</span>}
          </div>
          {live && <div className="mt-2.5 text-[11px] text-white/45 tracking-[.14em]">DBC POOL<div className="font-semibold f-mono text-[14px] tracking-normal text-white mt-0.5">{short(facts.pool)}</div></div>}
        </div>
        {[['Pool', short(facts.pool)], ['Config', short(facts.config)], ['Base mint', short(facts.baseMint)], ['Quote mint', facts.quoteSymbol], ['Graduation', facts.isMigrated == null ? 'Unknown' : facts.isMigrated ? 'Migrated' : 'Not graduated']].map(([k, v]) => (
          <div key={k} className="mt-3"><div className="text-[11px] text-white/40 tracking-[.12em]">{k.toUpperCase()}</div><div className="f-mono text-[14px] mt-0.5 text-white/90">{v}</div></div>
        ))}
      </aside>
      <div className="p-6">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-[24px] font-semibold tracking-[-0.01em]">{results.length} claims checked</h2>
          <span className="text-[12.5px] text-[#171D27]/45 text-right">{live ? `Read ${facts.readAt.slice(0, 19).replace('T', ' ')} UTC${facts.slot ? ` · slot ${facts.slot}` : ''}` : 'Sample receipt · mockup, not a live read'}</span>
        </div>
        <ClaimRows results={results} detailed={detailed}/>
        <p className="mt-4 text-[12.5px] text-[#171D27]/45 flex items-center gap-2"><AlertTriangle size={14} className="text-[#B79B68]"/>A verified claim is not a safe token. Unknown stays unknown.</p>
      </div>
    </div>
  )
}


function WalletModal({ open, wallets, checking, error, connectingName, wallet, walletAddr, footer, onClose, onConnect, onCheck }: {
  open: boolean; wallets: LaunchWallet[]; checking: boolean; error: string; connectingName: string
  wallet: LaunchWallet | null; walletAddr: string; footer: string
  onClose: () => void; onConnect: (w: LaunchWallet) => void; onCheck: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !connectingName) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, connectingName, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-label="Connect wallet">
      <motion.button aria-label="Close wallet picker" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => !connectingName && onClose()}
        className="absolute inset-0 bg-[#0D1119]/72 backdrop-blur-[6px] cursor-default"/>
      <motion.div initial={{ opacity: 0, y: 28, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .38, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full sm:max-w-[430px] max-h-[88vh] overflow-y-auto rounded-t-[24px] sm:rounded-[24px] bg-[#171D27] border border-[#B79B68]/35 shadow-[0_50px_120px_-30px_rgba(0,0,0,.9)]">
        <div className="h-[3px] bg-gradient-to-r from-transparent via-[#B79B68] to-transparent"/>
        <div className="p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <img src="/logo-mark.png" alt="" className="w-11 h-11 object-contain"/>
              <div>
                <h2 className="f-serif text-white text-[26px] leading-none font-medium">Connect wallet</h2>
                <p className="mt-1.5 text-[11px] tracking-[.14em] text-white/45 whitespace-nowrap">SOLANA MAINNET · KEYS STAY YOURS</p>
              </div>
            </div>
            <button autoFocus onClick={() => !connectingName && onClose()} aria-label="Close"
              className="shrink-0 w-9 h-9 rounded-full border border-white/15 text-white/65 hover:text-white hover:border-[#B79B68]/70 grid place-items-center">
              <X size={16}/>
            </button>
          </div>
          {error && <p role="alert" className="mt-5 rounded-xl border border-[#D66A60]/40 bg-[#D66A60]/[.08] px-4 py-3 text-[13.5px] text-[#F0C9C2] flex gap-2"><AlertTriangle size={16} className="shrink-0 mt-0.5"/>{error}</p>}
          {wallets.length ? (
            <div className="mt-6 space-y-2.5">
              {wallets.map(w => {
                const connecting = connectingName === w.name
                const current = walletAddr && wallet?.name === w.name
                return (
                  <button key={w.name} onClick={() => onConnect(w)} disabled={!!connectingName}
                    className="group w-full flex items-center gap-4 rounded-[16px] border border-white/10 bg-white/[.045] hover:bg-white/[.08] hover:border-[#B79B68]/65 disabled:opacity-55 px-4 py-3.5 text-left transition-colors">
                    <span className="w-11 h-11 shrink-0 rounded-[12px] bg-[#10141D] border border-white/10 grid place-items-center overflow-hidden">
                      {w.icon ? <img src={w.icon} alt="" className="w-8 h-8 object-contain"/> : <Wallet size={19} className="text-[#B79B68]"/>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-white font-semibold text-[16px] leading-tight truncate">{w.name}</span>
                      <span className="mt-1 flex items-center gap-1.5 text-[12px] text-[#9DBFA8]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#668A73]"/>{current ? `Connected ${short(walletAddr)}` : 'Detected'}
                      </span>
                    </span>
                    {connecting ? <Loader2 size={18} className="animate-spin text-[#B79B68] shrink-0"/>
                      : <ChevronRight size={18} className="text-white/35 group-hover:text-[#B79B68] shrink-0"/>}
                  </button>)
              })}
            </div>
          ) : (
            <div className="mt-6 rounded-[16px] border border-white/10 bg-white/[.045] px-5 py-6 text-center">
              <span className="mx-auto w-14 h-14 rounded-full border border-[#B79B68]/45 bg-[#B79B68]/10 grid place-items-center">
                {checking ? <Loader2 size={22} className="animate-spin text-[#B79B68]"/> : <Wallet size={22} className="text-[#B79B68]"/>}
              </span>
              <p className="mt-4 text-white font-semibold text-[16px]">{checking ? 'Looking for wallets…' : 'No Solana wallet detected'}</p>
              <p className="mt-2 text-[13.5px] leading-[1.6] text-white/55">Open this page inside your wallet app browser, Jupiter, Phantom or Solflare, or install a Solana wallet extension, then check again.</p>
              <button onClick={onCheck} disabled={checking}
                className="mt-5 rounded-full border border-[#B79B68]/70 text-[#D8C096] hover:bg-[#B79B68]/10 disabled:opacity-50 px-5 h-11 font-semibold inline-flex items-center gap-2">
                <RefreshCw size={15} className={checking ? 'animate-spin' : ''}/>Check again
              </button>
            </div>
          )}
          <p className="mt-6 pt-5 border-t border-white/10 text-[12.5px] leading-[1.6] text-white/45 flex gap-2">
            <ShieldCheck size={15} className="text-[#B79B68] shrink-0 mt-0.5"/>{footer}
          </p>
        </div>
      </motion.div>
    </div>
  )
}

function SealPanel({ facts, claims, results, initialAnchorTx }: { facts: ConfigFacts; claims: ClaimInput; results: ClaimResult[]; initialAnchorTx?: string }) {
  const live = facts.source === 'live' && !!facts.pool
  const [copied, setCopied] = useState('')
  const [payer, setPayer] = useState(facts.creator || '')
  const [sim, setSim] = useState<PreparedSeal | null>(null)
  const [simBusy, setSimBusy] = useState(false)
  const [error, setError] = useState('')
  const [wallet, setWallet] = useState<LaunchWallet | null>(null)
  const [wallets, setWallets] = useState<LaunchWallet[]>([])
  const [walletOpen, setWalletOpen] = useState(false)
  const [connectingName, setConnectingName] = useState('')
  const [checkingWallets, setCheckingWallets] = useState(false)
  const [walletAddr, setWalletAddr] = useState('')
  const [anchoring, setAnchoring] = useState(false)
  const [anchorTx, setAnchorTx] = useState(initialAnchorTx && isValidSignature(initialAnchorTx) ? initialAnchorTx : '')
  const [anchorVerified, setAnchorVerified] = useState<boolean | null>(null)
  const url = live ? sealUrl(location.origin, facts.pool!, claims, anchorTx || undefined) : ''
  useEffect(() => { setPayer(facts.creator || ''); setSim(null); setError('') }, [facts.pool, facts.creator])
  useEffect(() => { setSim(null) }, [claims.lockedPct, claims.creatorFeePct, claims.migrationQuote])
  useEffect(() => {
    if (!anchorTx || !facts.pool) { setAnchorVerified(null); return }
    let liveCheck = true
    verifySealAnchor(anchorTx, facts.pool).then(a => { if (liveCheck) setAnchorVerified(a.anchored) }).catch(() => { if (liveCheck) setAnchorVerified(false) })
    return () => { liveCheck = false }
  }, [anchorTx, facts.pool])
  useEffect(() => {
    if (!walletOpen) return
    setWallets(detectWallets())
    const t = setInterval(() => setWallets(detectWallets()), 1000)
    const stop = setTimeout(() => clearInterval(t), 10000)
    return () => { clearInterval(t); clearTimeout(stop) }
  }, [walletOpen])
  const copy = async (label: string, text: string) => { await navigator.clipboard?.writeText(text); setCopied(label) }
  async function openWalletPicker() {
    setError(''); setWalletOpen(true); setCheckingWallets(true)
    try { setWallets(await waitForWallets()) } finally { setCheckingWallets(false) }
  }
  async function connect(w: LaunchWallet) {
    setError(''); setConnectingName(w.name)
    try {
      const addr = await w.connect()
      setWallet(w); setWalletAddr(addr); setWalletOpen(false)
      if (addr !== payer.trim()) { setPayer(addr); setSim(null) }
    } catch (e: any) { setError(e?.message || 'Wallet connection was declined.') }
    finally { setConnectingName('') }
  }
  async function simulate() {
    setSimBusy(true); setError(''); setSim(null)
    try { setSim(await prepareSealAttestation(payer, facts, claims, results)) }
    catch (e: any) { setError(e?.message || 'Simulation failed. Nothing was sent.') }
    finally { setSimBusy(false) }
  }
  async function anchor() {
    if (!wallet || !sim || walletAddr !== sim.payer) return
    setAnchoring(true); setError('')
    try {
      const sig = await signAndSendSealAttestation(wallet, sim, facts, claims, results)
      setAnchorTx(sig); setAnchorVerified(true)
    } catch (e: any) { setError(e?.message || 'Anchoring did not complete.') }
    finally { setAnchoring(false) }
  }
  if (!live) return (
    <div className="rounded-[18px] border border-[#B79B68]/50 bg-[#FBF8F1] p-6 text-[14.5px] text-[#171D27]/65">
      The Seal needs a live pool read. Verify a real Meteora DBC launch first; a sample never gets sealed.
    </div>)
  const canAnchor = !!sim && !!wallet && walletAddr === sim.payer && !anchorTx
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className="rounded-[18px] bg-[#171D27] text-white p-6 shadow-[0_30px_70px_-30px_rgba(23,29,39,.7)]">
        <p className="text-[11px] tracking-[.18em] text-[#B79B68] flex items-center gap-2"><Stamp size={14}/>SIGILLUM SEAL{anchorTx ? ' · ANCHORED ON-CHAIN' : ''}</p>
        <h2 className="f-serif text-[30px] mt-3">Put the receipt beside the launch.</h2>
        <p className="mt-2 text-[14.5px] leading-[1.6] text-white/60">The seal link re-reads this pool live and re-issues every verdict, so anyone can re-verify instead of trusting a screenshot. The badge carries the result anywhere in the Meteora ecosystem.</p>
        <div className="mt-5 [&>svg]:max-w-full [&>svg]:h-auto" dangerouslySetInnerHTML={{ __html: badgeSvg(facts, results) }}/>
        <label className="block mt-5 text-[11px] tracking-[.14em] text-white/45">SEAL LINK
          <input readOnly value={url} onFocus={e => e.target.select()} className="mt-1.5 w-full rounded-xl bg-[#10141D] border border-white/10 px-3 h-11 text-white/85 text-[13px] f-mono outline-none"/>
        </label>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button onClick={() => copy('link', url)} className="rounded-full bg-[#B79B68] text-[#171D27] px-5 h-10 font-semibold flex items-center gap-2 text-[14px]"><Copy size={15}/>{copied === 'link' ? 'Copied' : 'Copy seal link'}</button>
          <button onClick={() => { const b = new Blob([badgeSvg(facts, results)], { type: 'image/svg+xml' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'sigillum-seal.svg'; a.click() }}
            className="rounded-full border border-white/20 px-5 h-10 flex items-center gap-2 text-[14px]"><Download size={15}/>Download badge</button>
          <button onClick={() => copy('embed', sealEmbedHtml(url, facts, results))} className="rounded-full border border-white/20 px-5 h-10 flex items-center gap-2 text-[14px]"><Code2 size={15}/>{copied === 'embed' ? 'Copied' : 'Copy embed'}</button>
          <button onClick={() => copy('markdown', sealEmbedMarkdown(url, facts, results))} className="rounded-full border border-white/20 px-5 h-10 flex items-center gap-2 text-[14px]"><Copy size={15}/>{copied === 'markdown' ? 'Copied' : 'Copy markdown'}</button>
        </div>
      </section>
      <section className="rounded-[18px] bg-white border border-[#171D27]/[.07] p-6 shadow-[0_12px_32px_-16px_rgba(23,29,39,.18)]">
        <p className="text-[11px] tracking-[.18em] text-[#8a744a]">ON-CHAIN ATTESTATION</p>
        <h2 className="f-serif text-[30px] mt-3">Anchor the receipt hash.</h2>
        <p className="mt-2 text-[14.5px] leading-[1.6] text-[#171D27]/60">A memo transaction anchors this receipt's SHA-256 hash on Solana mainnet, paid by the creator. Connect the payer wallet, simulate first, then sign and anchor. Simulation sends nothing and spends nothing; signing spends the network fee.</p>
        {anchorTx ? (
          <div className="mt-5 rounded-xl bg-[#F3F0E8] border border-[#668A73]/50 p-4 text-[13.5px] space-y-2">
            <p className="text-[#4c6b57] font-semibold flex items-center gap-2"><Stamp size={16}/>Anchored on-chain{anchorVerified === true ? ' · memo verified' : anchorVerified === null ? ' · verifying memo…' : ' · memo not verified yet'}</p>
            <p className="f-mono text-[11.5px] break-all text-[#171D27]/60">{anchorTx}</p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <a href={anchorTxUrl(anchorTx)} target="_blank" rel="noreferrer" className="rounded-full bg-[#171D27] text-white px-5 h-10 font-semibold inline-flex items-center gap-2 text-[14px]">View transaction <ExternalLink size={14}/></a>
              <button onClick={() => copy('anchored-link', url)} className="rounded-full border border-[#171D27]/20 px-5 h-10 inline-flex items-center gap-2 text-[14px]"><Copy size={15}/>{copied === 'anchored-link' ? 'Copied' : 'Copy anchored seal link'}</button>
            </div>
          </div>
        ) : (
          <>
            <label className="block mt-5 text-[11px] tracking-[.14em] text-[#171D27]/45">PAYER WALLET (PUBLIC ADDRESS)
              <input value={payer} onChange={e => { setPayer(e.target.value); setSim(null) }} placeholder="Creator wallet address"
                className="mt-1.5 w-full rounded-xl bg-[#F3F0E8] border border-[#171D27]/15 px-3 h-11 text-[13px] f-mono outline-none focus:border-[#B79B68]"/>
            </label>
            {error && <p role="alert" className="mt-3 text-[13.5px] text-[#C2543F] flex gap-2"><AlertTriangle size={16} className="shrink-0"/>{error}</p>}
            {sim && (
              <div className="mt-4 rounded-xl bg-[#F3F0E8] border border-[#668A73]/40 p-4 text-[13.5px] space-y-1.5">
                <p className="text-[#4c6b57] font-semibold flex items-center gap-2"><Check size={15}/>Simulation passed on mainnet</p>
                <p>Estimated fee: <strong>{(sim.estimatedFeeLamports / 1e9).toFixed(6)} SOL</strong> · payer balance {(sim.payerBalanceLamports / 1e9).toFixed(4)} SOL{sim.unitsConsumed ? ` · ${sim.unitsConsumed.toLocaleString()} compute units` : ''}</p>
                <p className="f-mono text-[11.5px] break-all text-[#171D27]/55">memo {sim.memo}</p>
                <p className="text-[#171D27]/55">{canAnchor
                  ? 'Nothing signed or sent yet. Signing anchors exactly this memo and spends the fee above.'
                  : 'Nothing signed or sent. Connect the payer wallet above to sign and anchor this memo.'}</p>
              </div>)}
            <div className="mt-5 flex flex-wrap gap-3">
              {!walletAddr
                ? <button onClick={openWalletPicker} className="rounded-full bg-[#B79B68] hover:bg-[#c8ab7a] text-[#171D27] px-6 h-11 font-semibold flex items-center gap-2"><Wallet size={16}/>Connect Wallet</button>
                : <button onClick={openWalletPicker} title="Change wallet" className="rounded-full border border-[#171D27]/20 hover:border-[#B79B68] px-4 h-11 flex items-center gap-2 text-[13.5px]">
                    {wallet?.icon ? <img src={wallet.icon} alt="" className="w-5 h-5 rounded-md object-contain"/> : <Wallet size={15}/>}
                    {wallet?.name} {short(walletAddr)}<span className="text-[#8a744a] font-medium">Change</span>
                  </button>}
              {!sim
                ? <button onClick={simulate} disabled={simBusy || anchoring || !payer.trim()} className="rounded-full bg-[#171D27] disabled:opacity-50 text-white px-6 h-11 font-semibold flex items-center gap-2">
                    {simBusy ? <Loader2 size={16} className="animate-spin"/> : <ShieldCheck size={16}/>}Simulate on-chain seal
                  </button>
                : canAnchor
                  ? <button onClick={anchor} disabled={anchoring} className="rounded-full bg-[#D66A60] disabled:opacity-50 text-white px-6 h-11 font-semibold flex items-center gap-2">
                      {anchoring ? <Loader2 size={16} className="animate-spin"/> : <Stamp size={16}/>}Sign &amp; anchor seal
                    </button>
                  : <button onClick={openWalletPicker} className="rounded-full bg-[#171D27] text-white px-6 h-11 font-semibold flex items-center gap-2"><Wallet size={16}/>Connect payer wallet</button>}
            </div>
            <p className="mt-3 text-[12.5px] text-[#171D27]/45">Jupiter, Phantom, Solflare, Backpack, Glow and other Solana wallets. On phone, open this page inside your wallet app browser. Sigillum never holds your keys.</p>
            <p className="mt-2 text-[12.5px] text-[#171D27]/45">Jupiter may show “Unexpected error analyzing transaction” on its confirm screen. That is Jupiter's preview analyzer failing on this memo transaction, not the Sigillum simulation above. If Confirm is enabled you can still confirm; nothing is sent until you do.</p>
          </>
        )}
      </section>
      <WalletModal open={walletOpen} wallets={wallets} checking={checkingWallets} error={error} connectingName={connectingName}
        wallet={wallet} walletAddr={walletAddr}
        footer="Sigillum builds and simulates the seal attestation. Your wallet signs it. Connecting shares only your public address."
        onClose={() => setWalletOpen(false)} onConnect={connect} onCheck={openWalletPicker}/>
    </div>
  )
}

function LaunchScreen({ onLaunched }: { onLaunched: (pool: string, claims: ClaimInput) => void }) {
  const [form, setForm] = useState<LaunchInput>(LAUNCH_DEFAULTS)
  const [wallet, setWallet] = useState<LaunchWallet | null>(null)
  const [wallets, setWallets] = useState<LaunchWallet[]>([])
  const [walletOpen, setWalletOpen] = useState(false)
  const [connectingName, setConnectingName] = useState('')
  const [checkingWallets, setCheckingWallets] = useState(false)
  const [walletAddr, setWalletAddr] = useState('')
  const [prepared, setPrepared] = useState<PreparedLaunch | null>(null)
  const [stage, setStage] = useState<'idle' | 'connecting' | 'simulating' | 'signing' | 'done'>('idle')
  const [error, setError] = useState('')
  const [signature, setSignature] = useState('')
  const errors = validateLaunchInput(form)
  const set = (k: keyof LaunchInput, v: string) => {
    setPrepared(null); setError('')
    setForm(f => ({ ...f, [k]: ['name', 'symbol', 'uri'].includes(k) ? v : Number(v) || 0 }))
  }
  useEffect(() => {
    setWallets(detectWallets())
    const t = setInterval(() => setWallets(detectWallets()), 1000)
    const stop = setTimeout(() => clearInterval(t), 10000)
    return () => { clearInterval(t); clearTimeout(stop) }
  }, [walletOpen])
  async function openWalletPicker() {
    setError(''); setWalletOpen(true); setCheckingWallets(true)
    try { setWallets(await waitForWallets()) } finally { setCheckingWallets(false) }
  }
  async function connect(w: LaunchWallet) {
    setError(''); setStage('connecting'); setConnectingName(w.name)
    try {
      setWalletAddr(await w.connect()); setWallet(w); setPrepared(null); setWalletOpen(false)
    } catch (e: any) { setError(e?.message || 'Wallet connection was declined.') }
    finally { setStage('idle'); setConnectingName('') }
  }
  async function simulate() {
    if (!walletAddr || errors.length) return
    setError(''); setStage('simulating')
    try { setPrepared(await prepareLaunch(walletAddr, form)) }
    catch (e: any) { setError(e?.message || 'Simulation failed. Nothing was sent.') }
    finally { setStage('idle') }
  }
  async function launch() {
    if (!wallet || !prepared) return
    setError(''); setStage('signing')
    try {
      const sig = await signAndSendLaunch(wallet, prepared)
      setSignature(sig); setStage('done')
      onLaunched(prepared.pool, launchClaims(form))
    } catch (e: any) { setError(e?.message || 'Launch did not complete.'); setStage('idle') }
  }
  const field = (k: keyof LaunchInput, label: string, hint: string, type = 'text') => (
    <label className="block text-[11px] tracking-[.08em] text-white/45">{label.toUpperCase()}
      <input type={type} inputMode={type === 'number' ? 'decimal' : undefined} value={String(form[k])} onChange={e => set(k, e.target.value)}
        className="mt-1.5 w-full rounded-xl bg-[#10141D] border border-white/10 px-3 h-11 text-white text-[15px] outline-none focus:border-[#B79B68]"/>
      <span className="block mt-1 text-[11.5px] tracking-normal text-white/35 normal-case">{hint}</span>
    </label>)
  const cost = prepared?.estimatedCostLamports != null ? (prepared.estimatedCostLamports / 1e9).toFixed(4) : null
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_.95fr] gap-9 lg:gap-16">
      <motion.div {...fade()}>
        <p className="text-[#B79B68] text-[13px] font-medium tracking-[.18em]">LAUNCH WITH A RECEIPT · METEORA DBC MAINNET</p>
        <h1 className="mt-4 text-white text-[42px] lg:text-[58px] leading-[1.04] font-medium tracking-[-0.02em]">Launch it locked.<br/><span className="f-serif italic font-normal text-[#B79B68]">Prove it after.</span></h1>
        <p className="mt-5 text-[#C9CBD2] text-[17px] leading-[1.55] max-w-[490px]">Create a Meteora DBC config and pool from your own wallet, with the claims written into the config: permanent lock, creator fee cap, anti-sniper decay, graduation threshold. The moment it lands, Sigillum reads the pool back and issues the receipt.</p>
        <div className="mt-6 rounded-[16px] border border-[#D66A60]/40 bg-[#D66A60]/[.08] p-4 text-[13.5px] leading-[1.55] text-[#F0C9C2] flex gap-3 max-w-[520px]">
          <AlertTriangle size={18} className="shrink-0 mt-0.5"/>
          <p><strong className="text-white">Mainnet, irreversible.</strong> Signing creates a real token and pool and spends real SOL on rent and fees. The config cannot be edited after. Sigillum never holds your keys; your wallet signs. A receipt proves config claims, not that a token is safe.</p>
        </div>
        <ol className="mt-6 space-y-2 text-[14px] text-white/60 max-w-[520px]">
          {['Connect Jupiter, Phantom, Solflare or any Solana wallet', 'Set the claims the config must keep', 'Simulate: see the exact SOL cost before signing', 'Sign in your wallet, then read the receipt'].map((s, i) => (
            <li key={s} className="flex gap-3"><span className="f-mono text-[#B79B68]">{i + 1}</span>{s}</li>))}
        </ol>
      </motion.div>
      <motion.div {...fade(.12)}>
        <div className="rounded-[20px] bg-white/[.06] border border-white/10 backdrop-blur-md p-6 shadow-[0_30px_80px_-30px_rgba(0,0,0,.8)]">
          <div className="grid grid-cols-2 gap-3">
            {field('name', 'Token name', 'Written to token metadata')}
            {field('symbol', 'Symbol', '1-10 letters or numbers')}
          </div>
          <div className="mt-3">{field('uri', 'Metadata URI', 'Logo or metadata JSON URL')}</div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {field('supply', 'Total supply', '6 decimals, immutable authority', 'number')}
            {field('graduationSol', 'Graduates at (SOL)', 'Migration quote threshold', 'number')}
            {field('permanentLockPct', 'Permanent lock %', 'Claim: liquidity locked', 'number')}
            {field('creatorFeePct', 'Creator fee share %', 'Claim: creator fee cap', 'number')}
            {field('startFeePct', 'Anti-sniper start fee %', 'Cliff fee at launch', 'number')}
            {field('endFeePct', 'Decays to %', `Over ${form.decayMinutes} minutes`, 'number')}
          </div>
          <div className="mt-3">{field('decayMinutes', 'Decay window (minutes)', 'Exponential fee scheduler', 'number')}</div>
          {errors.length > 0 && (form.name || form.symbol) && <p className="mt-3 text-[13px] text-[#E8A49A]">{errors[0]}</p>}
          {error && <p role="alert" className="mt-3 text-[13.5px] text-[#E8A49A] flex gap-2"><AlertTriangle size={16} className="shrink-0"/>{error}</p>}
          {prepared && stage !== 'done' && (
            <div className="mt-4 rounded-xl bg-[#10141D] border border-[#668A73]/40 p-4 text-[13.5px] text-white/75 space-y-1.5">
              <p className="text-[#9DBFA8] font-semibold flex items-center gap-2"><Check size={15}/>Simulation passed on mainnet</p>
              <p>Estimated cost: <strong className="text-white">{cost ? `${cost} SOL` : 'rent + fees'}</strong> · wallet balance {(prepared.payerBalanceLamports / 1e9).toFixed(4)} SOL{prepared.unitsConsumed ? ` · ${prepared.unitsConsumed.toLocaleString()} compute units` : ''}</p>
              <p className="f-mono text-[12px] text-white/50">pool {short(prepared.pool)} · config {short(prepared.config)} · mint {short(prepared.baseMint)}</p>
              <p>Receipt will check: {form.permanentLockPct}% locked, creator fee at most {form.creatorFeePct}%, graduates at {form.graduationSol} SOL.</p>
              <p className="text-white/50">Jupiter may show “Unexpected error analyzing transaction” on its confirm screen. That is Jupiter's preview analyzer failing on the DBC transaction, not this simulation. If Confirm is enabled you can still confirm; nothing is sent until you do.</p>
            </div>)}
          {stage === 'done' && <p className="mt-4 text-[13.5px] text-[#9DBFA8]">Launched. Reading the pool back for its receipt… <span className="f-mono text-[12px]">{short(signature)}</span></p>}
          <div className="mt-5 flex flex-wrap gap-3">
            {!walletAddr
              ? <div className="w-full">
                  <button onClick={openWalletPicker} disabled={stage !== 'idle'}
                    className="w-full sm:w-auto rounded-full bg-[#B79B68] hover:bg-[#c8ab7a] disabled:opacity-50 text-[#171D27] px-7 h-[52px] font-semibold flex items-center justify-center gap-2.5 shadow-[0_16px_36px_-14px_rgba(183,155,104,.75)]">
                    <Wallet size={18}/>Connect Wallet
                  </button>
                  <p className="mt-2.5 text-[12.5px] text-white/40">Jupiter, Phantom, Solflare, Backpack, Glow and other Solana wallets. On phone, open this page inside your wallet app browser.</p>
                </div>
              : <>
                  <button onClick={openWalletPicker} title="Change wallet" className="rounded-full border border-white/15 hover:border-[#B79B68]/70 text-white/75 px-4 h-[52px] flex items-center gap-2 text-[13.5px]">
                    {wallet?.icon ? <img src={wallet.icon} alt="" className="w-5 h-5 rounded-md object-contain"/> : <Wallet size={15}/>}
                    {wallet?.name} {short(walletAddr)}<span className="text-[#B79B68] font-medium">Change</span>
                  </button>
                  {!prepared
                    ? <button onClick={simulate} disabled={stage !== 'idle' || errors.length > 0} className="rounded-full bg-[#B79B68] disabled:opacity-50 text-[#171D27] px-6 h-[52px] font-semibold flex items-center gap-2">
                        {stage === 'simulating' ? <Loader2 size={17} className="animate-spin"/> : <ShieldCheck size={17}/>}Simulate launch</button>
                    : <button onClick={launch} disabled={stage !== 'idle'} className="rounded-full bg-[#D66A60] disabled:opacity-50 text-white px-6 h-[52px] font-semibold flex items-center gap-2">
                        {stage === 'signing' ? <Loader2 size={17} className="animate-spin"/> : <Rocket size={17}/>}Sign &amp; launch on mainnet</button>}
                </>}
          </div>
          <p className="mt-4 text-[12.5px] text-white/40">{walletAddr ? 'Signing rebuilds the same pool with a fresh blockhash and re-simulates before broadcast.' : 'No wallet connected, nothing can be signed.'} Simulation sends nothing and spends nothing.</p>
        </div>
      </motion.div>
      <WalletModal open={walletOpen} wallets={wallets} checking={checkingWallets} error={error} connectingName={connectingName}
        wallet={wallet} walletAddr={walletAddr}
        footer="Sigillum builds and simulates the launch. Your wallet signs it. Connecting shares only your public address."
        onClose={() => setWalletOpen(false)} onConnect={connect} onCheck={openWalletPicker}/>
    </div>
  )
}

export default function App() {
  const params = new URLSearchParams(location.search)
  const [screen, setScreen] = useState<Screen>((params.get('s') as Screen) || 'verify')
  const [address, setAddress] = useState(params.get('a') || '')
  const [inputText, setInputText] = useState(() => {
    const c = parseSealClaims(params, { lockedPct: 100, creatorFeePct: 50, migrationQuote: 85 })
    return { lockedPct: String(c.lockedPct), creatorFeePct: String(c.creatorFeePct), migrationQuote: String(c.migrationQuote) }
  })
  const input: ClaimInput = { lockedPct: Number(inputText.lockedPct) || 0, creatorFeePct: Number(inputText.creatorFeePct) || 0, migrationQuote: Number(inputText.migrationQuote) || 0 }
  const setInput = (v: ClaimInput) => setInputText({ lockedPct: String(v.lockedPct), creatorFeePct: String(v.creatorFeePct), migrationQuote: String(v.migrationQuote) })
  const cleanNum = (raw: string) => { let s = raw.replace(/[^0-9.]/g, ''); const dot = s.indexOf('.'); if (dot >= 0) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, ''); if (s.startsWith('.')) s = '0' + s; const [a, b] = s.split('.'); const int = a.replace(/^0+(?=\d)/, ''); return b === undefined ? int : `${int || '0'}.${b}` }
  const [facts, setFacts] = useState<ConfigFacts>(SAMPLE_FACTS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const results = useMemo(() => evaluateClaims(facts, input), [facts, input])
  const lockedResult = results[0]

  async function verify(addr = address, target: Screen = 'result') {
    setBusy(true); setError('')
    try {
      const f = await readLaunch(addr)
      setFacts(f)
      setScreen(target)
    } catch (e: any) { setError(e?.message || 'Read failed. Nothing was verified.') }
    finally { setBusy(false) }
  }
  useEffect(() => {
    if (params.get('demo') === 'real') { setAddress(REAL_EXAMPLE_POOL); verify(REAL_EXAMPLE_POOL) }
    else if (params.get('s') === 'seal' && params.get('a')) verify(params.get('a')!, 'seal')
  }, [])
  const nav = (s: Screen, label: string) => <button onClick={() => setScreen(s)} className={`hidden md:block text-[13.5px] ${screen === s ? 'text-white' : 'text-white/60 hover:text-white'}`}>{label}</button>

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F3F0E8] text-[#171D27]">
      <div className="relative bg-[#171D27] grain overflow-hidden">
        <div className="absolute inset-0" style={{ background: 'radial-gradient(1100px 520px at 78% -18%, rgba(183,155,104,.28), transparent 62%), radial-gradient(800px 480px at 8% 118%, rgba(135,144,157,.22), transparent 60%), linear-gradient(180deg,#1D2431 0%,#171D27 78%)' }} />
        <svg className="absolute bottom-0 left-0 w-full opacity-[.30]" height="240" viewBox="0 0 1440 300" preserveAspectRatio="none">
          {[0,1,2,3,4].map(i => <path key={i} d={`M0 ${250-i*38} C 300 ${190-i*30}, 520 ${285-i*26}, 820 ${215-i*32} S 1280 ${150-i*24}, 1440 ${205-i*28} L1440 300 L0 300 Z`} fill={i%2 ? 'rgba(183,155,104,.10)' : 'rgba(243,240,232,.05)'} />)}
        </svg>
        <header className="relative z-10 flex justify-center px-4 pt-6">
          <nav aria-label="Primary" className="flex items-center gap-5 sm:gap-7 rounded-full border border-white/12 bg-white/[.05] backdrop-blur-md pl-4 pr-2 py-2 shadow-[0_18px_50px_-20px_rgba(0,0,0,.8)]">
            <button onClick={() => setScreen('verify')} className="flex items-center gap-2.5"><img src="/logo-mark.png" alt="" className="w-8 h-8 object-contain"/><span className="text-white font-semibold tracking-[.18em] text-[13px]">SIGILLUM</span></button>
            {nav('verify', 'Verify')}{nav('launch', 'Launch')}{nav('result', 'Result')}{nav('receipt', 'Receipts')}{nav('seal', 'Seal')}{nav('methodology', 'Methodology')}
            <button onClick={() => setScreen(screen === 'launch' ? 'verify' : 'launch')} className="rounded-full bg-[#B79B68] text-[#171D27] text-[13.5px] font-semibold px-5 h-10 hover:bg-[#c8ab7a]">{screen === 'launch' ? 'Verify launch' : 'Launch with receipt'}</button>
          </nav>
        </header>

        {screen === 'verify' && (
          <div className="relative z-10 max-w-[1180px] mx-auto px-6 lg:px-10 pt-10 lg:pt-14 pb-12 grid grid-cols-1 lg:grid-cols-[1.05fr_.95fr] gap-9 lg:gap-16">
            <motion.div {...fade()}>
              <p className="text-[#B79B68] text-[13px] font-medium tracking-[.18em]">LAUNCH CLAIM RECEIPTS · METEORA DBC</p>
              <h1 className="mt-4 text-white text-[42px] lg:text-[62px] leading-[1.04] font-medium tracking-[-0.02em]">Claims are easy<br/>to make.<br/><span className="f-serif italic font-normal text-[#B79B68]">Verify them.</span></h1>
              <p className="mt-5 text-[#C9CBD2] text-[17px] leading-[1.55] max-w-[470px]">Paste a launch. Sigillum reads the actual on-chain configuration and receipts every claim: true, false, or unknown.</p>
              <p className="mt-4 f-serif italic text-white/50">Verify Claims. Build Trust.</p>
            </motion.div>
            <motion.div {...fade(.12)} className="lg:pt-8">
              <form onSubmit={e => { e.preventDefault(); verify() }} className="rounded-[20px] bg-white/[.06] border border-white/10 backdrop-blur-md p-6 shadow-[0_30px_80px_-30px_rgba(0,0,0,.8)]">
                <label htmlFor="addr" className="text-[12px] tracking-[.16em] text-white/50 font-medium">POOL, CONFIG, OR TOKEN ADDRESS</label>
                <div className="mt-3 flex gap-2.5">
                  <div className="flex-1 min-w-0 flex items-center gap-2.5 rounded-full bg-[#10141D] border border-white/10 px-5 h-[52px]">
                    <Link2 size={16} className="text-white/40 shrink-0"/>
                    <input id="addr" value={address} onChange={e => setAddress(e.target.value)} placeholder="Paste launch address…" className="bg-transparent outline-none text-white text-[15px] w-full placeholder:text-white/35"/>
                  </div>
                  <button disabled={busy || !address.trim()} className="rounded-full bg-[#B79B68] disabled:opacity-50 text-[#171D27] px-6 h-[52px] font-semibold flex items-center gap-2 shrink-0">
                    {busy ? <Loader2 size={17} className="animate-spin"/> : <>Verify <ArrowRight size={17}/></>}
                  </button>
                </div>
                <div className="mt-5 grid grid-cols-3 gap-3 text-white">
                  {([['lockedPct', 'Claimed locked %'], ['creatorFeePct', 'Max creator fee %'], ['migrationQuote', 'Graduates at']] as const).map(([k, label]) => (
                    <label key={k} className="text-[11px] tracking-[.08em] text-white/45">{label.toUpperCase()}
                      <input type="text" inputMode="decimal" value={inputText[k]} onChange={e => setInputText({ ...inputText, [k]: cleanNum(e.target.value) })}
                        className="mt-1.5 w-full rounded-xl bg-[#10141D] border border-white/10 px-3 h-10 text-white text-[15px] outline-none focus:border-[#B79B68]"/>
                    </label>))}
                </div>
                {error && <p role="alert" className="mt-4 text-[13.5px] text-[#E8A49A] flex gap-2"><AlertTriangle size={16}/>{error} No verdict was issued.</p>}
                <p className="mt-4 text-[13px] text-white/45 flex items-center gap-2"><ShieldCheck size={15} className="text-[#B79B68]"/>Read-only verification. No wallet connection required.</p>
                <button type="button" onClick={() => { setAddress(REAL_EXAMPLE_POOL); setInput({ lockedPct: 100, creatorFeePct: 50, migrationQuote: 12 }); verify(REAL_EXAMPLE_POOL) }}
                  className="mt-3 text-[13px] text-[#B79B68] underline underline-offset-4 hover:text-[#d3ba8a]">Try a real mainnet DBC pool</button>
                <div className="mt-6 pt-5 border-t border-white/10 flex items-center justify-between text-[12px] tracking-[.18em] text-white/50">
                  <span>CLAIM</span><span className="h-px flex-1 mx-4 bg-white/15"/><span>CONFIG</span><span className="h-px flex-1 mx-4 bg-white/15"/><span className="text-white">RECEIPT</span>
                </div>
              </form>
            </motion.div>
          </div>
        )}
        {screen === 'launch' && (
          <div className="relative z-10 max-w-[1180px] mx-auto px-6 lg:px-10 pt-10 lg:pt-14 pb-12">
            <LaunchScreen onLaunched={(pool, claims) => { setAddress(pool); setInput(claims); verify(pool) }}/>
          </div>
        )}
        {screen !== 'verify' && screen !== 'launch' && (
          <div className="relative z-10 max-w-[1180px] mx-auto px-6 lg:px-10 pt-10 pb-10">
            <p className="text-[#B79B68] text-[13px] font-medium tracking-[.18em]">{screen.toUpperCase()}</p>
            <h1 className="mt-3 text-white text-[38px] lg:text-[52px] leading-[1.05] font-medium tracking-[-0.02em]">
              {screen === 'result' ? 'Claim versus config.' : screen === 'receipt' ? 'The receipt.' : screen === 'seal' ? 'The Sigillum Seal.' : 'How a verdict is earned.'}
            </h1>
            <p className="mt-3 text-[#C9CBD2] text-[16px] max-w-[640px]">{screen === 'methodology'
              ? 'Fixed claims only. Every verdict names the config field behind it. Anything not in config is unknown.'
              : screen === 'seal' ? 'A receipt that travels: seal link, badge, and an on-chain attestation the creator can simulate, sign, and anchor.'
              : facts.source === 'live' ? 'Live mainnet read. A verified claim is not a safe token.' : 'Sample receipt below. Paste a real launch to replace it with a live read.'}</p>
          </div>
        )}
      </div>

      {(screen === 'verify' || screen === 'result') && <Shortfall r={lockedResult}/>}

      <main className="max-w-[1180px] mx-auto px-6 lg:px-10 py-8 pb-14">
        {screen === 'launch' && (
          <div className="grid lg:grid-cols-3 gap-6">
            {[['Config first, claims inside', 'Permanent lock, creator fee share, fee decay and graduation threshold are written into the Meteora DBC PoolConfig at creation. They are not marketing copy; anyone can read them.'],
              ['Your wallet, your token', 'Sigillum builds the transaction and simulates it. Your wallet (Jupiter, Phantom, Solflare, Backpack, Glow or any Solana wallet) signs it. No keys are handed over, and no token is launched for you.'],
              ['Receipt immediately after', 'Once confirmed, Sigillum reads the new pool back through the same verifier and receipts every claim. Locked, fee cap and graduation should read TRUE; team intent stays UNKNOWN.']]
              .map(([t, d]) => (
              <article key={t} className="bg-white rounded-[16px] border border-[#171D27]/[.07] p-6 shadow-[0_12px_32px_-16px_rgba(23,29,39,.18)]">
                <h3 className="font-semibold text-[18px]">{t}</h3><p className="mt-2 text-[14.5px] leading-[1.6] text-[#171D27]/60">{d}</p>
              </article>))}
          </div>
        )}
        {(screen === 'verify' || screen === 'result') && (
          <motion.div {...fade(.2)}><ReceiptCard facts={facts} results={results} detailed={screen === 'result'}/>
            {screen === 'result' && <div className="no-print mt-6 flex flex-wrap gap-3">
              <button onClick={() => setScreen('receipt')} className="rounded-full bg-[#171D27] text-white px-6 h-11 font-medium flex items-center gap-2">Open shareable receipt <ArrowRight size={16}/></button>
              {facts.source === 'live' && <button onClick={() => setScreen('seal')} className="rounded-full bg-[#B79B68] text-[#171D27] px-6 h-11 font-semibold flex items-center gap-2"><Stamp size={16}/>Get the Sigillum Seal</button>}
              <button onClick={() => setScreen('verify')} className="rounded-full border border-[#171D27]/20 px-6 h-11 font-medium">Verify another launch</button>
            </div>}
          </motion.div>
        )}
        {screen === 'receipt' && (
          <motion.div {...fade()} className="relative mx-auto max-w-[860px] bg-[#FBF8F1] border border-[#B79B68]/50 shadow-[0_40px_90px_-35px_rgba(23,29,39,.35)] p-7 sm:p-10 overflow-hidden">
            <div className="absolute inset-3 border border-[#B79B68]/40 pointer-events-none"/>
            <img src="/logo-mark.png" alt="" className="absolute -right-10 -bottom-10 w-64 opacity-[.07] pointer-events-none"/>
            <div className="relative">
              <div className="flex items-start justify-between gap-4">
                <img src="/logo-lockup.png" alt="Sigillum" className="h-12 sm:h-14 object-contain"/>
                <div className="text-right"><p className="text-[11px] tracking-[.18em] text-[#171D27]/50">VERIFICATION RECEIPT</p>
                <p className="f-mono text-[12px] mt-1">{facts.source === 'live' ? `SIG-${short(facts.config)}` : 'SAMPLE RECEIPT'}</p></div>
              </div>
              <h2 className="f-serif text-[34px] mt-8">Launch Claim Receipt</h2>
              <p className="text-[#171D27]/60 mt-1">Declared claims against the actual Meteora DBC configuration.</p>
              {facts.source === 'live' && (facts.tokenName || facts.tokenSymbol) && (
                <p className="mt-3 text-[15px]"><span className="text-[11px] tracking-[.14em] text-[#171D27]/45 mr-2">TOKEN</span>
                  <span className="font-semibold">{facts.tokenName || short(facts.baseMint)}</span>
                  {facts.tokenSymbol && <span className="text-[#8a744a] font-medium"> ${facts.tokenSymbol}</span>}</p>)}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-7 text-[13px]">
                {[['Pool', short(facts.pool)], ['Config', short(facts.config)], ['Base mint', short(facts.baseMint)], ['Read', facts.source === 'live' ? facts.readAt.slice(0, 10) : 'Sample']].map(([k, v]) => (
                  <div key={k}><p className="text-[11px] tracking-[.14em] text-[#171D27]/45">{k.toUpperCase()}</p><p className="f-mono mt-1">{v}</p></div>))}
              </div>
              <div className="mt-6"><ClaimRows results={results} detailed/></div>
              <p className="mt-6 text-[13px] text-[#171D27]/55 flex gap-2"><AlertTriangle size={15} className="text-[#B79B68] shrink-0"/>This receipt reflects the configuration at read time. Verified claim ≠ safe token. Unknown stays unknown.</p>
              <div className="no-print mt-7 flex flex-wrap gap-3">
                <button onClick={() => { navigator.clipboard?.writeText(location.href); setCopied(true) }} className="rounded-full border border-[#171D27]/20 px-5 h-10 flex items-center gap-2 text-[14px]"><Copy size={15}/>{copied ? 'Copied' : 'Copy link'}</button>
                <button onClick={() => { const b = new Blob([JSON.stringify({ facts, results }, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'sigillum-receipt.json'; a.click() }}
                  className="rounded-full border border-[#171D27]/20 px-5 h-10 flex items-center gap-2 text-[14px]"><Download size={15}/>Download JSON</button>
                <button onClick={() => window.print()} className="rounded-full bg-[#171D27] text-white px-5 h-10 flex items-center gap-2 text-[14px]"><Printer size={15}/>Print / PDF</button>
                {facts.source === 'live' && <button onClick={() => setScreen('seal')} className="rounded-full bg-[#B79B68] text-[#171D27] px-5 h-10 font-semibold flex items-center gap-2 text-[14px]"><Stamp size={15}/>Sigillum Seal</button>}
              </div>
            </div>
          </motion.div>
        )}
        {screen === 'seal' && (
          <motion.div {...fade()}>
            {busy && <p className="mb-6 text-[14.5px] text-[#171D27]/60 flex items-center gap-2"><Loader2 size={16} className="animate-spin"/>Reading the pool live for its seal…</p>}
            {error && <p role="alert" className="mb-6 text-[14.5px] text-[#C2543F] flex gap-2"><AlertTriangle size={16}/>{error} No seal was issued.</p>}
            <SealPanel facts={facts} claims={input} results={results} initialAnchorTx={params.get('tx') || undefined}/>
            <div className="mt-6"><ReceiptCard facts={facts} results={results} detailed/></div>
          </motion.div>
        )}
        {screen === 'methodology' && (
          <div className="grid lg:grid-cols-2 gap-6">
            {[
              ['Locked liquidity', 'partner/creator permanent-locked % + initialized liquidity vesting %. Claimable % is shown, never hidden. Protocol minimum locked is 10%, so “locked” can mean 90% withdrawable.'],
              ['Creator fee', 'creator_trading_fee_percentage: creator share of bonding-curve trading fees. Not the trading fee itself.'],
              ['Fee decay', 'pool_fees.base_fee scheduler mode and factors. Zero factors means a constant fee. Rate-limiter mode is deprecated and is never relabelled as decay.'],
              ['Token authority', 'token_update_authority. Immutable (1) is TRUE for mint revoked. Mint-retained modes (3, 4) are FALSE. Update-only modes are UNKNOWN.'],
              ['Migration threshold', 'migration_quote_threshold, converted only for known quote mints (SOL, USDC). Unknown decimals stay UNKNOWN.'],
              ['Everything else', 'Team intent, future sells, safety: not in config. UNKNOWN. A failed RPC read issues no verdict at all.'],
            ].map(([t, d]) => (
              <article key={t} className="bg-white rounded-[16px] border border-[#171D27]/[.07] p-6 shadow-[0_12px_32px_-16px_rgba(23,29,39,.18)]">
                <h3 className="font-semibold text-[18px]">{t}</h3><p className="mt-2 text-[14.5px] leading-[1.6] text-[#171D27]/60">{d}</p>
              </article>))}
            <p className="lg:col-span-2 text-[13.5px] text-[#171D27]/55">Reads use the official Meteora DBC SDK against a public Solana RPC, read-only.
              <a className="underline underline-offset-4 ml-1 inline-flex items-center gap-1" href="https://docs.meteora.ag/developer-guides/dbc/program/accounts" target="_blank" rel="noreferrer">DBC account docs <ExternalLink size={13}/></a></p>
          </div>
        )}
        <footer className="flex flex-wrap gap-2 justify-between items-center pt-10 text-[12.5px] text-[#171D27]/55">
          <span><span className="font-semibold text-[#171D27]">The Shortfall.</span> The bar that doesn’t reach.</span>
          <span className="f-mono">unknown stays unknown</span>
        </footer>
      </main>
    </div>
  )
}
