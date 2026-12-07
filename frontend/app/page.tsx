'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import SculptureHero from '@/components/ui/liquid-sculpture-hero'
import { PillBase } from '@/components/ui/3d-adaptive-navigation-bar'

export default function Home() {
  const r = useRouter()
  const [show, setShow] = useState(false)
  useEffect(() => {
    // logged-in users go straight to the app, everyone else sees the landing page
    if (localStorage.getItem('at')) r.replace('/dashboard')
    else setShow(true)
  }, [])
  if (!show) return null
  return (
    <main className="relative">
      <div className="fixed top-5 left-0 right-0 z-50 flex justify-center pointer-events-none">
        <div className="pointer-events-auto">
          <PillBase
            items={[
              { label: 'Home', id: 'home', href: '/' },
              { label: 'Log in', id: 'login', href: '/login' },
              { label: 'Register', id: 'register', href: '/register' },
            ]}
          />
        </div>
      </div>
      <SculptureHero
        showNav={false}
        brand="MedMinder"
        eyebrow="Medication adherence platform"
        headline={'Never miss\na dose again.'}
        headlineAccent="a dose again."
        body="Reminders, prescriptions, allergy checks and live care-team sync, in one calm place for patients, doctors and caregivers."
        primaryCta={{ label: 'Get started', href: '/register' }}
        secondaryCta={{ label: 'Log in', href: '/login' }}
        backdropText="medminder"
        hint="Move across the form"
        imageAlt="Abstract metallic sculpture made of flowing particles"
      />
    </main>
  )
}
