import { ArrowRight, CheckCircle2, Rocket, ListChecks, Wrench, Boxes } from 'lucide-react'
import Card from '../components/ui/Card'
import ConnectLink from '../components/ui/ConnectLink'
import {
  ABOUT_INTRO, HOW_IT_WORKS, ARCHITECTURE, IMPLEMENT_STEPS, IN_SCOPE, FUTURE_SCOPE, PREREQUISITES,
} from '../config/aboutContent'
import { canSeeSetup } from '../utils/aboutAccess'

function SectionTitle({ icon: Icon, children }) {
  return (
    <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-800">
      <Icon className="h-5 w-5 text-indigo-600" aria-hidden="true" />
      {children}
    </h3>
  )
}

function BulletList({ items, icon: Icon, tone }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item} className="flex gap-2 text-sm text-slate-700">
          <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

// Setup commands for the owner only
function SetupSteps() {
  return (
    <section className="space-y-3">
      <SectionTitle icon={Wrench}>How to implement</SectionTitle>
      <ol className="space-y-3">
        {IMPLEMENT_STEPS.map((step, i) => (
          <li key={step.title} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-semibold text-slate-800">{i + 1}. {step.title}</p>
            {step.text && <p className="mt-1 text-sm text-slate-600">{step.text}</p>}
            {step.code && (
              <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{step.code}</pre>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

// One page that explains the app: how it works, how to set it up, what it covers and what you need.
// "How to implement" shows only to the owner (admin login, or a local run with login off).
function AboutPage({ publicView = false }) {
  const showSetup = !publicView && canSeeSetup()
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">About DataFlow</h2>
        <p className="mt-1 max-w-4xl text-slate-600">{ABOUT_INTRO}</p>
      </div>

      <section className="space-y-3">
        <SectionTitle icon={Boxes}>How the app works</SectionTitle>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {HOW_IT_WORKS.map((step, i) => (
            <div key={step.title} className="relative rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">{i + 1}</span>
                <span className="font-semibold text-slate-800">{step.title}</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{step.text}</p>
              {i < HOW_IT_WORKS.length - 1 && i % 3 !== 2 && (
                <ArrowRight className="absolute -right-3 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-slate-400 md:block" aria-hidden="true" />
              )}
            </div>
          ))}
        </div>
        <Card title="Architecture">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {ARCHITECTURE.map((part) => (
              <div key={part.name}>
                <dt className="text-sm font-semibold text-slate-800">{part.name}</dt>
                <dd className="mt-1 text-sm text-slate-600">{part.text}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </section>

      {showSetup && <SetupSteps />}

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="In scope">
          <BulletList items={IN_SCOPE} icon={CheckCircle2} tone="text-emerald-600" />
        </Card>
        <Card title="Future scope">
          <BulletList items={FUTURE_SCOPE} icon={Rocket} tone="text-indigo-600" />
        </Card>
      </section>

      <section className="space-y-3">
        <SectionTitle icon={ListChecks}>Prerequisites</SectionTitle>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {PREREQUISITES.map((block) => (
            <Card key={block.group} title={block.group}>
              <BulletList items={block.items} icon={CheckCircle2} tone="text-slate-400" />
            </Card>
          ))}
        </div>
      </section>

      <p className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
        Questions or ideas? <ConnectLink />
      </p>
    </div>
  )
}

export default AboutPage
