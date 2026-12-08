const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withMainActivity,
  withMainApplication,
} = require('expo/config-plugins');

const ALARM_LAUNCHER_MODULE_KT = (packageName) => `package ${packageName}

import android.app.ActivityOptions
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class AlarmLauncherModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "AlarmLauncher"

  private fun requestCodeFor(alarmId: Int): Int = 900_000 + (alarmId and 0xFFFF)

  private fun createLaunchIntent(alarmId: Int): Intent? {
    val context = reactApplicationContext
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)
      ?: return null
    intent.addFlags(
      Intent.FLAG_ACTIVITY_NEW_TASK or
        Intent.FLAG_ACTIVITY_SINGLE_TOP or
        Intent.FLAG_ACTIVITY_CLEAR_TOP
    )
    intent.putExtra("wihn_alarm_launch", true)
    intent.putExtra("wihn_alarm_id", alarmId)
    return intent
  }

  @ReactMethod
  fun scheduleAlarmLaunch(alarmIdDouble: Double, triggerAtMsDouble: Double) {
    val alarmId = alarmIdDouble.toInt()
    val triggerAtMs = triggerAtMsDouble.toLong()
    if (triggerAtMs <= System.currentTimeMillis()) return

    val context = reactApplicationContext
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
      return
    }

    val launchIntent = createLaunchIntent(alarmId) ?: return
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val requestCode = requestCodeFor(alarmId)

    val pendingIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      val options = ActivityOptions.makeBasic().apply {
        setPendingIntentBackgroundActivityStartMode(
          ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
        )
      }.toBundle()
      PendingIntent.getActivity(context, requestCode, launchIntent, flags, options)
    } else {
      PendingIntent.getActivity(context, requestCode, launchIntent, flags)
    }

    val info = AlarmManager.AlarmClockInfo(triggerAtMs, pendingIntent)
    alarmManager.setAlarmClock(info, pendingIntent)
  }

  @ReactMethod
  fun cancelAlarmLaunch(alarmIdDouble: Double) {
    val alarmId = alarmIdDouble.toInt()
    val context = reactApplicationContext
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val launchIntent = createLaunchIntent(alarmId) ?: return
    val flags = PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
    val existing = PendingIntent.getActivity(
      context,
      requestCodeFor(alarmId),
      launchIntent,
      flags
    )
    if (existing != null) {
      alarmManager.cancel(existing)
      existing.cancel()
    }
  }
}
`;

const ALARM_LAUNCHER_PACKAGE_KT = (packageName) => `package ${packageName}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class AlarmLauncherPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(AlarmLauncherModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;

function withAlarmPermissionsAndManifest(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults;
    AndroidConfig.Permissions.ensurePermissions(manifest, [
      'android.permission.USE_FULL_SCREEN_INTENT',
      'android.permission.WAKE_LOCK',
    ]);

    const mainApp = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    const activities = mainApp.activity || [];
    const mainActivity = activities.find(
      (a) => a.$?.['android:name'] === '.MainActivity'
    );
    if (mainActivity) {
      mainActivity.$['android:showWhenLocked'] = 'true';
      mainActivity.$['android:turnScreenOn'] = 'true';
    }
    return mod;
  });
}

function withAlarmMainActivity(config) {
  return withMainActivity(config, (mod) => {
    let src = mod.modResults.contents;

    if (!src.includes('import android.content.Intent')) {
      src = src.replace(
        'import android.os.Bundle',
        'import android.content.Intent\nimport android.os.Bundle\nimport android.view.WindowManager'
      );
    }

    if (!src.includes('applyAlarmWindowFlags')) {
      src = src.replace(
        'super.onCreate(null)',
        'super.onCreate(null)\n    applyAlarmWindowFlags(intent)'
      );

      const helperMethods = `
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    applyAlarmWindowFlags(intent)
  }

  private fun applyAlarmWindowFlags(intent: Intent?) {
    if (intent?.getBooleanExtra("wihn_alarm_launch", false) == true) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        setShowWhenLocked(true)
        setTurnScreenOn(true)
      } else {
        @Suppress("DEPRECATION")
        window.addFlags(
          WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        )
      }
    }
  }
`;
      src = src.replace(
        '  override fun getMainComponentName(): String = "main"',
        `${helperMethods}\n  override fun getMainComponentName(): String = "main"`
      );
    }

    mod.modResults.contents = src;
    return mod;
  });
}

function withAlarmMainApplication(config) {
  return withMainApplication(config, (mod) => {
    let src = mod.modResults.contents;
    if (!src.includes('add(AlarmLauncherPackage())')) {
      src = src.replace(
        '// add(MyReactNativePackage())',
        '// add(MyReactNativePackage())\n          add(AlarmLauncherPackage())'
      );
    }
    mod.modResults.contents = src;
    return mod;
  });
}

function withAlarmNativeFiles(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const packageName =
        mod.android?.package || 'com.wihn.wihnnotes';
      const packagePath = packageName.replace(/\./g, '/');
      const targetDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/java',
        packagePath
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, 'AlarmLauncherModule.kt'),
        ALARM_LAUNCHER_MODULE_KT(packageName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'AlarmLauncherPackage.kt'),
        ALARM_LAUNCHER_PACKAGE_KT(packageName),
        'utf8'
      );
      return mod;
    },
  ]);
}

module.exports = function withAlarmLauncher(config) {
  config = withAlarmPermissionsAndManifest(config);
  config = withAlarmMainActivity(config);
  config = withAlarmMainApplication(config);
  config = withAlarmNativeFiles(config);
  return config;
};
