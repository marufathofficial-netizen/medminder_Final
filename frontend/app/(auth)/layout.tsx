'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import SculptureHero from '@/components/ui/liquid-sculpture-hero'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  // the WebGL panel is only mounted on wide screens, phones just get the form
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const f = () => setWide(mq.matches)
    f(); mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [])
  return (
    <div className="auth-shell">
      <section className="auth-form">
        <div className="auth-top">
          <Link href="/" className="brand" style={{ fontSize: '1.35rem' }}>Med<i>Minder</i></Link>
          <Link href="/" className="back">Home</Link>
        </div>
        <div className="auth-body">{children}</div>
        <p className="auth-foot">MEDICATION ADHERENCE PLATFORM</p>
      </section>
      {wide && (
        <aside className="auth-art">
          <SculptureHero
            showNav={false}
            showCredit={false}
            background="#E3E0DA"
            height="100%"
            eyebrow="For patients, caregivers and doctors"
            headline={'Care that\nstays on time.'}
            headlineAccent="stays on time."
            body=""
            primaryCta={{ label: '', href: '#' }}
            secondaryCta={{ label: '', href: '#' }}
            backdropText="care"
            hint="Move across the form"
            imageAlt="Abstract metallic sculpture made of flowing particles"
          />
        </aside>
      )}
    </div>
  )
}
