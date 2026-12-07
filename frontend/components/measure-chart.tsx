'use client'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

/** Kept in its own file so the (large) chart library is only downloaded when a chart is actually shown. */
export default function MeasureChart({ type, rows }: { type: string; rows: { d: string; v: number; v2?: number }[] }) {
  return (
    <div className="card h-56"><b>{type}</b>
      <ResponsiveContainer width="100%" height="90%">
        <LineChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(21,21,20,.12)" /><XAxis dataKey="d" /><YAxis domain={['auto', 'auto']} /><Tooltip /><Legend />
          <Line dataKey="v" name={type === 'BP' ? 'Systolic' : type} stroke="#151514" isAnimationActive={false} dot={rows.length < 40} />
          {type === 'BP' && <Line dataKey="v2" name="Diastolic" stroke="#B23A2E" isAnimationActive={false} dot={rows.length < 40} />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
