package dev.testingoracles.launchargs

import android.app.Activity
import android.content.Context
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

/**
 * Remembers the activity before its JavaScript starts. `appContext.currentActivity`
 * is only set once the activity resumes, which can be after the JavaScript asks.
 */
class LaunchArgsPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> {
    activity = WeakReference(activityContext as? Activity)
    return emptyList()
  }

  companion object {
    internal var activity = WeakReference<Activity>(null)
  }
}
