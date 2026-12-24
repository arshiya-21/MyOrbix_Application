// Subscription reminder emails (myorbix-db/lib/subscription-alert.js), sent through the central mail_outbox, as
// SandMan's daily subscription alert (ScheduledSubscriptionAlertImpl).
// On a timer (SUBSCRIPTION_MAIL_SECONDS, 3600 s = every hour; 0 stops it): each active line and plan of each active
// customer is checked; a reminder goes only on exactly 30, 15, 7, 3, 1 days left, the end day and the day after it,
// once each (subscription_reminder), so checking often never sends the same email twice.
import { runSubscriptionReminders } from '../../../myorbix-db/lib/subscription-alert.js'
import { NOTIFY_TO } from '../../../myorbix-db/lib/requests.js'

/** @param {{ central, log, everySeconds?: number }} deps */
export function createSubscriptionMailApi ({ central, log, everySeconds = Number(process.env.SUBSCRIPTION_MAIL_SECONDS ?? 3600) }) {
  let timer = null
  let busy = false

  async function runAll () {
    if (busy) return
    busy = true
    try {
      const r = await runSubscriptionReminders(central, { mpmMail: NOTIFY_TO })
      if (r.queued) log(`subscription: ${r.queued} reminder email${r.queued === 1 ? '' : 's'} queued`)
      if (r.skipped) log(`subscription: ${r.skipped} reminder(s) not sent - the customer has no admin or Customer Information email`)
    } catch (e) {
      log(`subscription: reminders not checked - ${String(e.message || e).slice(0, 300)}`)
    } finally {
      busy = false
    }
  }

  function start () {
    if (timer || !(everySeconds > 0)) return
    timer = setInterval(runAll, Math.max(60, everySeconds) * 1000)
    timer.unref()
    setTimeout(runAll, 8000).unref()
    log('subscription: renewal reminder emails are checked every hour (set SUBSCRIPTION_MAIL_SECONDS=0 to stop)')
  }
  const stop = () => { if (timer) clearInterval(timer); timer = null }

  return { start, stop, runAll }
}
