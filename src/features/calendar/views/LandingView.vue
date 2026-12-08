<script setup lang="ts">
import { useRouter } from 'vue-router'

import Button from '../components/ui/Button.vue'

const REPO_URL = 'https://github.com/CGowdy/flex-calendar'

const router = useRouter()

const capabilities = [
  {
    title: 'Chain reflow',
    body: 'Move one scheduled item and linked followers shift with it—sequence stays intact without manual renumbering.',
  },
  {
    title: 'Exception skip',
    body: 'Mark holidays, blackouts, or sick days once. Reflow skips those dates instead of packing work onto them.',
  },
  {
    title: 'Flexible layers',
    body: 'Keep plans, progress, and exceptions on separate tracks inside one calendar so each layer does one job.',
  },
] as const

function openDemo() {
  void router.push({ name: 'demo' })
}
</script>

<template>
  <div class="landing">
    <section class="hero" aria-labelledby="landing-brand">
      <div class="hero-copy">
        <p id="landing-brand" class="brand-lockup">Flex Calendar</p>
        <h1 class="hero-title">
          Schedules that reflow when life does
        </h1>
        <p class="hero-lede">
          A chain-aware calendar for lesson plans, content pipelines, and training ramps—
          drag one day, skip exceptions, keep every linked item in order.
        </p>
        <div class="hero-actions">
          <Button variant="primary" size="lg" @click="openDemo">
            View a demo
          </Button>
          <a
            class="ghost-link"
            :href="REPO_URL"
            target="_blank"
            rel="noreferrer"
          >
            View the code
          </a>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true">
        <div class="month-sketch">
          <div class="month-sketch-header">
            <span>Work Plan</span>
            <span class="month-sketch-badge">linked</span>
          </div>
          <div class="month-sketch-grid">
            <span
              v-for="cell in 14"
              :key="cell"
              class="month-sketch-cell"
              :class="{
                'is-item': cell === 3 || cell === 4 || cell === 8 || cell === 10,
                'is-exception': cell === 6,
                'is-weekend': cell === 5 || cell === 7 || cell === 12 || cell === 14,
              }"
            >
              <template v-if="cell === 3">Day 1</template>
              <template v-else-if="cell === 4">Day 2</template>
              <template v-else-if="cell === 6">Holiday</template>
              <template v-else-if="cell === 8">Day 3</template>
              <template v-else-if="cell === 10">Day 4</template>
            </span>
          </div>
          <p class="month-sketch-caption">Drag → chain skips the holiday</p>
        </div>
      </div>
    </section>

    <section class="panel" aria-labelledby="capabilities-title">
      <h2 id="capabilities-title" class="panel-title">Here’s what it can do</h2>
      <p class="panel-lede">
        Built for sequential work that must stay ordered while dates stay flexible.
      </p>
      <ul class="capability-list">
        <li
          v-for="item in capabilities"
          :key="item.title"
          class="capability-item"
        >
          <h3>{{ item.title }}</h3>
          <p>{{ item.body }}</p>
        </li>
      </ul>
    </section>

    <section class="panel panel-split" aria-labelledby="code-title">
      <div>
        <h2 id="code-title" class="panel-title">Here’s the code</h2>
        <p class="panel-lede">
          Flex Calendar is open source. Browse the Vue + Fastify implementation, issues, and
          portfolio demo wiring on GitHub.
        </p>
      </div>
      <a
        class="repo-link"
        :href="REPO_URL"
        target="_blank"
        rel="noreferrer"
      >
        github.com/CGowdy/flex-calendar
      </a>
    </section>

    <section class="panel panel-cta" aria-labelledby="demo-title">
      <div>
        <h2 id="demo-title" class="panel-title">Here’s a demo</h2>
        <p class="panel-lede">
          Open the seeded Portfolio Sample—no login. Try drag-and-drop chain reflow, exception
          skips, and reset when you want a clean slate.
        </p>
      </div>
      <Button variant="primary" size="lg" @click="openDemo">
        View a demo
      </Button>
    </section>

    <section class="panel panel-muted" aria-labelledby="account-title">
      <div>
        <h2 id="account-title" class="panel-title">Make an account</h2>
        <p class="panel-lede">
          Personal calendars and sign-in are on the roadmap. Accounts stay disabled until auth
          and write security are ready—demo remains open without a login.
        </p>
      </div>
      <div class="account-actions">
        <Button
          variant="secondary"
          size="lg"
          disabled
          title="Accounts are not available yet"
        >
          Sign in
        </Button>
        <Button
          variant="ghost"
          size="lg"
          disabled
          title="Accounts are not available yet"
        >
          Create account
        </Button>
        <p class="coming-soon">Coming soon</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.landing {
  --landing-ink: #0f172a;
  --landing-muted: #475569;
  --landing-line: #cbd5e1;
  --landing-surface: #f8fafc;
  --landing-accent: #1d4ed8;
  --landing-accent-soft: #dbeafe;
  --landing-exception: #b45309;
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 3.5rem;
  padding-bottom: 2rem;
}

.hero {
  display: grid;
  gap: 2rem;
  align-items: center;
  padding: 0.5rem 0 1rem;
}

@media (min-width: 900px) {
  .hero {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
    gap: 2.5rem;
    min-height: min(62vh, 560px);
  }
}

.brand-lockup {
  font-size: 1.75rem;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--landing-ink);
  line-height: 1.15;
}

.hero-title {
  margin-top: 0.85rem;
  font-size: clamp(1.75rem, 3.4vw, 2.35rem);
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.2;
  color: var(--landing-ink);
}

.hero-lede,
.panel-lede {
  margin-top: 0.85rem;
  max-width: 38rem;
  color: var(--landing-muted);
  font-size: 1.05rem;
  line-height: 1.55;
}

.hero-actions {
  margin-top: 1.5rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.85rem;
}

.ghost-link {
  display: inline-flex;
  align-items: center;
  min-height: 2.75rem;
  padding: 0 0.35rem;
  color: var(--landing-accent);
  font-weight: 600;
  text-decoration: none;
}

.ghost-link:hover {
  text-decoration: underline;
}

.hero-visual {
  display: flex;
  justify-content: center;
}

.month-sketch {
  width: 100%;
  max-width: 360px;
  border: 1px solid var(--landing-line);
  border-radius: 1rem;
  background:
    linear-gradient(160deg, #eff6ff 0%, #f8fafc 42%, #fff 100%);
  padding: 1rem;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.06);
}

.month-sketch-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--landing-ink);
}

.month-sketch-badge {
  border-radius: 999px;
  background: var(--landing-accent-soft);
  color: var(--landing-accent);
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 0.2rem 0.55rem;
}

.month-sketch-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.35rem;
}

.month-sketch-cell {
  aspect-ratio: 1;
  border-radius: 0.45rem;
  border: 1px dashed transparent;
  background: rgba(255, 255, 255, 0.65);
  font-size: 0.62rem;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--landing-ink);
}

.month-sketch-cell.is-weekend {
  background: transparent;
  border-color: #e2e8f0;
  color: transparent;
}

.month-sketch-cell.is-item {
  background: #2563eb;
  color: #fff;
}

.month-sketch-cell.is-exception {
  background: #fff7ed;
  border: 1px solid #fdba74;
  color: var(--landing-exception);
}

.month-sketch-caption {
  margin-top: 0.75rem;
  font-size: 0.75rem;
  color: var(--landing-muted);
}

.panel {
  border-top: 1px solid var(--landing-line);
  padding-top: 2rem;
}

.panel-title {
  font-size: 1.35rem;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: var(--landing-ink);
}

.capability-list {
  margin-top: 1.25rem;
  list-style: none;
  display: grid;
  gap: 1rem;
}

@media (min-width: 720px) {
  .capability-list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.capability-item {
  border: 1px solid var(--landing-line);
  border-radius: 0.9rem;
  background: var(--landing-surface);
  padding: 1rem 1.1rem;
}

.capability-item h3 {
  font-size: 1rem;
  font-weight: 650;
  color: var(--landing-ink);
}

.capability-item p {
  margin-top: 0.45rem;
  font-size: 0.92rem;
  line-height: 1.45;
  color: var(--landing-muted);
}

.panel-split,
.panel-cta,
.panel-muted {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1.25rem;
}

.repo-link {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--landing-line);
  border-radius: 0.85rem;
  background: #fff;
  padding: 0.85rem 1.1rem;
  color: var(--landing-ink);
  font-weight: 600;
  text-decoration: none;
}

.repo-link:hover {
  border-color: #94a3b8;
  background: var(--landing-surface);
}

.panel-muted {
  border-radius: 1rem;
  border: 1px dashed var(--landing-line);
  background: var(--landing-surface);
  padding: 1.25rem 1.35rem;
}

.account-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.coming-soon {
  width: 100%;
  font-size: 0.8rem;
  color: var(--landing-muted);
}

@media (prefers-color-scheme: dark) {
  .landing {
    --landing-ink: #f8fafc;
    --landing-muted: #94a3b8;
    --landing-line: #334155;
    --landing-surface: #0f172a;
    --landing-accent: #60a5fa;
    --landing-accent-soft: #1e3a8a;
  }

  .month-sketch {
    background: linear-gradient(160deg, #0f172a 0%, #111827 100%);
  }

  .month-sketch-cell {
    background: rgba(30, 41, 59, 0.8);
  }

  .month-sketch-cell.is-weekend {
    border-color: #334155;
  }

  .repo-link {
    background: #0b1220;
    color: var(--landing-ink);
  }
}
</style>
