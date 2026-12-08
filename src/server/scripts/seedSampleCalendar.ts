import {
  connectToDatabase,
  disconnectFromDatabase,
} from '../config/database.js'
import {
  ensurePortfolioSample,
  resetPortfolioSample,
} from '../services/demoSeedService.js'

async function seedSampleCalendar() {
  const shouldReset =
    process.argv.includes('--reset') || process.env.SEED_RESET === 'true'

  await connectToDatabase()

  if (shouldReset) {
    const calendar = await resetPortfolioSample({ wipeAll: false })
    console.log('Reset portfolio sample calendar.', {
      id: calendar.id,
      name: calendar.name,
      presetKey: calendar.presetKey,
      items: calendar.scheduledItems.length,
    })
  } else {
    const { calendar, created } = await ensurePortfolioSample()
    if (created) {
      console.log('Seeded portfolio sample calendar.', {
        id: calendar.id,
        name: calendar.name,
        presetKey: calendar.presetKey,
        items: calendar.scheduledItems.length,
      })
    } else {
      console.log(
        'Portfolio sample already exists, skipping seeding. Pass --reset to recreate.'
      )
    }
  }

  await disconnectFromDatabase()
}

seedSampleCalendar().catch(async (error) => {
  console.error('Failed to seed portfolio sample calendar', error)
  await disconnectFromDatabase()
  process.exit(1)
})
