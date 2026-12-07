'use client'
import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, download } from '@/lib/api'
import { useApp, useRun } from '@/lib/ui'

export default function Reports() {
  const { pid, can, rev } = useApp()
  const [days, setDays] = useState(30)
  const [s, setS] = useState<any>(null)
  const { run, Msg } = useRun()
  useEffect(() => { setS(null); if (can('adherence')) api(`/patients/${pid}/adherence?days=${days}`).then(setS).catch(() => 0) }, [pid, days, rev])
  if (!can('adherence')) return <p>You do not have access to adherence data for this patient.</p>
  return (
    <>
      <h1>Adherence dashboard</h1>
      {Msg}
      <div className="mb-3">{[7, 30, 90].map((d) => <button key={d} className={days === d ? 'btn' : 'btn2'} onClick={() => setDays(d)}>{d} days</button>)}
        <button className="btn2" onClick={() => run(() => download(`/patients/${pid}/report.pdf?days=${days}`, 'medminder-report.pdf'))}>Export PDF for doctor visit</button></div>
      {s && <>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
          {[['Adherence', (s.rate ?? '-') + '%'], ['Taken', s.taken], ['Missed', s.missed], ['Skipped', s.skipped], ['Streak (days)', s.streak]].map(([l, v]) => <div key={l as string} className="card text-center"><b className="text-2xl">{v}</b><br />{l}</div>)}
        </div>
        <div className="card h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={s.daily}><CartesianGrid strokeDasharray="3 3" stroke="rgba(21,21,20,.12)" /><XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} /><YAxis allowDecimals={false} /><Tooltip /><Legend /><Bar dataKey="taken" stackId="a" fill="#2F6F4E" /><Bar dataKey="missed" stackId="a" fill="#B23A2E" /><Bar dataKey="skipped" stackId="a" fill="#C9A13A" /></BarChart></ResponsiveContainer></div>
        <div className="card"><h2>By medication</h2><table><thead><tr><th>Medication</th><th>Rate</th><th>Taken</th><th>Missed</th><th>Skipped</th></tr></thead><tbody>{s.byMed.map((m: any) => <tr key={m.name}><td>{m.name}</td><td>{m.rate}%</td><td>{m.taken}</td><td>{m.missed}</td><td>{m.skipped}</td></tr>)}</tbody></table></div>
      </>}
    </>
  )
}
