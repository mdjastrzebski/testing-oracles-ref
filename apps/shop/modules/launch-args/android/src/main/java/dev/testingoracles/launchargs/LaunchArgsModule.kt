package dev.testingoracles.launchargs

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Reads the extras of the launch intent: `am start … --es user alex --ei latency 0`. */
class LaunchArgsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LaunchArgs")

    Function("get") { name: String ->
      @Suppress("DEPRECATION") // The typed getters need the type, which the caller does not know.
      LaunchArgsPackage.activity.get()?.intent?.extras?.get(name)?.toString()
    }
  }
}
