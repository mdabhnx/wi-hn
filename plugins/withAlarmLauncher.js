const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withMainActivity,
  withMainApplication,
} = require('expo/config-plugins');

const ALARM_AUDIO_PLAYER_KT = (packageName) => `package ${packageName}

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

object AlarmAudioPlayer {
  private var mediaPlayer: MediaPlayer? = null
  private var currentKey: String? = null
  private var vibrator: Vibrator? = null
  private var audioManager: AudioManager? = null
  private var focusRequest: AudioFocusRequest? = null
  private val handler = Handler(Looper.getMainLooper())
  private var fadeRunnable: Runnable? = null

  @Synchronized
  fun start(
    context: Context,
    key: String,
    soundFile: String?,
    customUri: String?,
    gradualVolume: Boolean,
    vibrate: Boolean
  ) {
    if (currentKey == key && mediaPlayer != null) {
      return
    }
    stop(context)
    currentKey = key

    val appCtx = context.applicationContext

    if (vibrate) {
      startVibration(appCtx)
    }

    if (soundFile == "vibrate_only") {
      return
    }

    val am = appCtx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    audioManager = am
    val alarmAttrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    if (am != null) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
          .setAudioAttributes(alarmAttrs)
          .setWillPauseWhenDucked(false)
          .build()
        focusRequest = req
        am.requestAudioFocus(req)
      } else {
        @Suppress("DEPRECATION")
        am.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      }
    }

    val player = createConfiguredPlayer(appCtx, alarmAttrs, soundFile, customUri)
      ?: return

    mediaPlayer = player
    if (gradualVolume) {
      var step = 0
      player.setVolume(0.15f, 0.15f)
      val runnable = object : Runnable {
        override fun run() {
          val activePlayer = mediaPlayer ?: return
          step += 1
          val vol = (0.15f + step * 0.12f).coerceAtMost(1.0f)
          try {
            activePlayer.setVolume(vol, vol)
          } catch (_: Throwable) {
            return
          }
          if (vol < 1.0f) {
            handler.postDelayed(this, 900L)
          }
        }
      }
      fadeRunnable = runnable
      handler.postDelayed(runnable, 900L)
    } else {
      player.setVolume(1.0f, 1.0f)
    }

    try {
      player.start()
    } catch (_: Throwable) {
      stop(appCtx)
    }
  }

  private fun createConfiguredPlayer(
    context: Context,
    alarmAttrs: AudioAttributes,
    soundFile: String?,
    customUri: String?
  ): MediaPlayer? {
    val candidates = mutableListOf<() -> MediaPlayer?>()

    if (!customUri.isNullOrBlank()) {
      candidates.add {
        MediaPlayer().apply {
          setAudioAttributes(alarmAttrs)
          setDataSource(context, Uri.parse(customUri))
          isLooping = true
          prepare()
        }
      }
    }

    val rawName = soundFile?.substringBeforeLast('.')?.takeIf { it.isNotBlank() }
    if (rawName != null) {
      val resId = context.resources.getIdentifier(rawName, "raw", context.packageName)
      if (resId != 0) {
        candidates.add {
          val afd = context.resources.openRawResourceFd(resId)
          MediaPlayer().apply {
            setAudioAttributes(alarmAttrs)
            setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
            afd.close()
            isLooping = true
            prepare()
          }
        }
      }
    }

    val defaultAlarmRes = context.resources.getIdentifier("alarm", "raw", context.packageName)
    if (defaultAlarmRes != 0) {
      candidates.add {
        val afd = context.resources.openRawResourceFd(defaultAlarmRes)
        MediaPlayer().apply {
          setAudioAttributes(alarmAttrs)
          setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
          afd.close()
          isLooping = true
          prepare()
        }
      }
    }

    val systemAlarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    if (systemAlarmUri != null) {
      candidates.add {
        MediaPlayer().apply {
          setAudioAttributes(alarmAttrs)
          setDataSource(context, systemAlarmUri)
          isLooping = true
          prepare()
        }
      }
    }

    for (factory in candidates) {
      try {
        val mp = factory()
        if (mp != null) return mp
      } catch (_: Throwable) {
        // Try next fallback source
      }
    }
    return null
  }

  private fun startVibration(context: Context) {
    val vib = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
      vm?.defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    } ?: return

    vibrator = vib
    val pattern = longArrayOf(0L, 550L, 300L, 550L)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val effect = VibrationEffect.createWaveform(pattern, 0)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        val attrs = android.os.VibrationAttributes.Builder()
          .setUsage(android.os.VibrationAttributes.USAGE_ALARM)
          .build()
        vib.vibrate(effect, attrs)
      } else {
        @Suppress("DEPRECATION")
        val audioAttrs = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
        @Suppress("DEPRECATION")
        vib.vibrate(effect, audioAttrs)
      }
    } else {
      @Suppress("DEPRECATION")
      vib.vibrate(pattern, 0)
    }
  }

  @Synchronized
  fun stop(context: Context? = null) {
    currentKey = null
    fadeRunnable?.let { handler.removeCallbacks(it) }
    fadeRunnable = null

    try {
      mediaPlayer?.let {
        if (it.isPlaying) it.stop()
        it.release()
      }
    } catch (_: Throwable) {
      // Ignore
    }
    mediaPlayer = null

    try {
      vibrator?.cancel()
    } catch (_: Throwable) {
      // Ignore
    }
    vibrator = null

    val am = audioManager ?: (context?.applicationContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager)
    if (am != null) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        focusRequest?.let { am.abandonAudioFocusRequest(it) }
      } else {
        @Suppress("DEPRECATION")
        am.abandonAudioFocus(null)
      }
    }
    focusRequest = null
  }
}
`;

const ALARM_SERVICE_KT = (packageName) => `package ${packageName}

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat

class AlarmService : Service() {
  companion object {
    const val CHANNEL_ID = "wihn_alarm_service_channel"
    const val NOTIFICATION_ID = 94001
    const val ACTION_START = "${packageName}.ACTION_START_ALARM_SERVICE"
    const val ACTION_STOP = "${packageName}.ACTION_STOP_ALARM_SERVICE"
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      AlarmAudioPlayer.stop(this)
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }

    val alarmId = intent?.getIntExtra("wihn_alarm_id", -1) ?: -1
    val alarmKind = intent?.getStringExtra("wihn_alarm_kind") ?: "alarm"
    val title = intent?.getStringExtra("wihn_alarm_title")?.takeIf { it.isNotBlank() } ?: "WI@HN Alarm"
    val body = intent?.getStringExtra("wihn_alarm_body")?.takeIf { it.isNotBlank() } ?: "Tap to open alarm"
    val soundFile = intent?.getStringExtra("wihn_alarm_sound") ?: "alarm.wav"
    val customUri = intent?.getStringExtra("wihn_alarm_custom_uri")
    val gradualVolume = intent?.getBooleanExtra("wihn_alarm_gradual", false) ?: false
    val vibrate = intent?.getBooleanExtra("wihn_alarm_vibrate", true) ?: true

    ensureServiceChannel()

    val launchIntent = (packageManager.getLaunchIntentForPackage(packageName)
      ?: Intent(this, MainActivity::class.java)).apply {
      addFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_SINGLE_TOP or
          Intent.FLAG_ACTIVITY_CLEAR_TOP
      )
      putExtra("wihn_alarm_launch", true)
      putExtra("wihn_alarm_id", alarmId)
      putExtra("wihn_alarm_kind", alarmKind)
    }

    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val fullScreenPendingIntent = PendingIntent.getActivity(
      this,
      910_000 + (alarmId and 0xFFFF),
      launchIntent,
      piFlags
    )

    val notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setSilent(true)
      .setContentIntent(fullScreenPendingIntent)
      .setFullScreenIntent(fullScreenPendingIntent, true)
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    AlarmAudioPlayer.start(
      context = this,
      key = "\${alarmKind}_\${alarmId}",
      soundFile = soundFile,
      customUri = customUri,
      gradualVolume = gradualVolume,
      vibrate = vibrate
    )

    try {
      startActivity(launchIntent)
    } catch (_: Throwable) {
      // Full-screen intent notification handles lock screen / background presentation
    }

    return START_STICKY
  }

  override fun onDestroy() {
    AlarmAudioPlayer.stop(this)
    super.onDestroy()
  }

  private fun ensureServiceChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    val existing = nm.getNotificationChannel(CHANNEL_ID)
    if (existing != null) return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Active Alarm Screen",
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      description = "Displays full-screen alarm takeover and keeps alarm audio running"
      lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
      setBypassDnd(true)
      setSound(null, null)
      enableVibration(false)
    }
    nm.createNotificationChannel(channel)
  }
}
`;

const ALARM_RECEIVER_KT = (packageName) => `package ${packageName}

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import androidx.core.content.ContextCompat

class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
    val wakeLock = powerManager?.newWakeLock(
      PowerManager.PARTIAL_WAKE_LOCK,
      "${packageName}:AlarmReceiverWakeLock"
    )
    wakeLock?.acquire(10_000L)

    try {
      val serviceIntent = Intent(context, AlarmService::class.java).apply {
        action = AlarmService.ACTION_START
        putExtras(intent)
      }
      ContextCompat.startForegroundService(context, serviceIntent)
    } finally {
      if (wakeLock?.isHeld == true) {
        wakeLock.release()
      }
    }
  }
}
`;

const ALARM_LAUNCHER_MODULE_KT = (packageName) => `package ${packageName}

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class AlarmLauncherModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  companion object {
    @Volatile
    private var activeReactContext: ReactApplicationContext? = null

    fun emitAlarmLaunch(alarmId: Int, alarmKind: String) {
      val ctx = activeReactContext ?: return
      if (!ctx.hasActiveReactInstance()) return
      val payload = Arguments.createMap().apply {
        putInt("alarmId", alarmId)
        putString("kind", alarmKind)
      }
      ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("wihnAlarmTriggered", payload)
    }
  }

  init {
    activeReactContext = reactContext
  }

  override fun getName(): String = "AlarmLauncher"

  private fun requestCodeFor(alarmId: Int, alarmKind: String): Int {
    val base = if (alarmKind == "todo") 950_000 else 900_000
    return base + (alarmId and 0xFFFF)
  }

  private fun createShowIntent(alarmId: Int, alarmKind: String): PendingIntent? {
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
    intent.putExtra("wihn_alarm_kind", alarmKind)
    return PendingIntent.getActivity(
      context,
      requestCodeFor(alarmId, alarmKind) + 50_000,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  @ReactMethod
  fun scheduleAlarmLaunch(
    alarmIdDouble: Double,
    triggerAtMsDouble: Double,
    alarmKind: String,
    title: String,
    body: String,
    soundFile: String?,
    customUri: String?,
    gradualVolume: Boolean,
    vibrate: Boolean
  ) {
    val alarmId = alarmIdDouble.toInt()
    val triggerAtMs = triggerAtMsDouble.toLong()
    if (triggerAtMs <= System.currentTimeMillis()) return

    val context = reactApplicationContext
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return

    val receiverIntent = Intent(context, AlarmReceiver::class.java).apply {
      putExtra("wihn_alarm_id", alarmId)
      putExtra("wihn_alarm_kind", alarmKind)
      putExtra("wihn_alarm_title", title)
      putExtra("wihn_alarm_body", body)
      putExtra("wihn_alarm_sound", soundFile ?: "alarm.wav")
      putExtra("wihn_alarm_custom_uri", customUri)
      putExtra("wihn_alarm_gradual", gradualVolume)
      putExtra("wihn_alarm_vibrate", vibrate)
    }

    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val requestCode = requestCodeFor(alarmId, alarmKind)
    val broadcastIntent = PendingIntent.getBroadcast(context, requestCode, receiverIntent, flags)

    val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()
    if (canExact) {
      val showIntent = createShowIntent(alarmId, alarmKind)
      if (showIntent != null) {
        val info = AlarmManager.AlarmClockInfo(triggerAtMs, showIntent)
        alarmManager.setAlarmClock(info, broadcastIntent)
      } else {
        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, broadcastIntent)
      }
    } else {
      alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, broadcastIntent)
    }
  }

  @ReactMethod
  fun cancelAlarmLaunch(alarmIdDouble: Double, alarmKind: String) {
    val alarmId = alarmIdDouble.toInt()
    val context = reactApplicationContext
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val receiverIntent = Intent(context, AlarmReceiver::class.java)
    val flags = PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
    val existing = PendingIntent.getBroadcast(
      context,
      requestCodeFor(alarmId, alarmKind),
      receiverIntent,
      flags
    )
    if (existing != null) {
      alarmManager.cancel(existing)
      existing.cancel()
    }
  }

  @ReactMethod
  fun startAlarmSound(
    alarmIdDouble: Double,
    alarmKind: String,
    soundFile: String?,
    customUri: String?,
    gradualVolume: Boolean,
    vibrate: Boolean
  ) {
    val alarmId = alarmIdDouble.toInt()
    AlarmAudioPlayer.start(
      context = reactApplicationContext,
      key = "\${alarmKind}_\${alarmId}",
      soundFile = soundFile,
      customUri = customUri,
      gradualVolume = gradualVolume,
      vibrate = vibrate
    )
  }

  @ReactMethod
  fun stopAlarmSound() {
    val context = reactApplicationContext
    AlarmAudioPlayer.stop(context)
    try {
      val stopIntent = Intent(context, AlarmService::class.java).apply {
        action = AlarmService.ACTION_STOP
      }
      context.startService(stopIntent)
    } catch (_: Throwable) {
      // Service may not be running
    }
  }

  @ReactMethod
  fun clearAlarmWindowFlags() {
    val activity = reactApplicationContext.currentActivity as? MainActivity ?: return
    activity.runOnUiThread {
      activity.clearAlarmWindowFlags()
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
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.USE_EXACT_ALARM',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'android.permission.VIBRATE',
      'android.permission.POST_NOTIFICATIONS',
    ]);

    const mainApp = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    const activities = mainApp.activity || [];
    const mainActivity = activities.find(
      (a) => a.$?.['android:name'] === '.MainActivity'
    );
    if (mainActivity && mainActivity.$) {
      delete mainActivity.$['android:showWhenLocked'];
      delete mainActivity.$['android:turnScreenOn'];
    }

    mainApp.receiver = mainApp.receiver || [];
    if (!mainApp.receiver.some((r) => r.$?.['android:name'] === '.AlarmReceiver')) {
      mainApp.receiver.push({
        $: {
          'android:name': '.AlarmReceiver',
          'android:enabled': 'true',
          'android:exported': 'false',
        },
      });
    }

    mainApp.service = mainApp.service || [];
    if (!mainApp.service.some((s) => s.$?.['android:name'] === '.AlarmService')) {
      mainApp.service.push({
        $: {
          'android:name': '.AlarmService',
          'android:enabled': 'true',
          'android:exported': 'false',
          'android:foregroundServiceType': 'mediaPlayback',
        },
      });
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
    val isAlarmLaunch = intent?.getBooleanExtra("wihn_alarm_launch", false) == true
    if (isAlarmLaunch) {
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
      val alarmId = intent?.getIntExtra("wihn_alarm_id", -1) ?: -1
      val alarmKind = intent?.getStringExtra("wihn_alarm_kind") ?: "alarm"
      if (alarmId >= 0) {
        AlarmLauncherModule.emitAlarmLaunch(alarmId, alarmKind)
      }
    } else {
      clearAlarmWindowFlags()
    }
  }

  fun clearAlarmWindowFlags() {
    intent?.removeExtra("wihn_alarm_launch")
    intent?.removeExtra("wihn_alarm_id")
    intent?.removeExtra("wihn_alarm_kind")
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(false)
      setTurnScreenOn(false)
    } else {
      @Suppress("DEPRECATION")
      window.clearFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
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
        path.join(targetDir, 'AlarmAudioPlayer.kt'),
        ALARM_AUDIO_PLAYER_KT(packageName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'AlarmService.kt'),
        ALARM_SERVICE_KT(packageName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'AlarmReceiver.kt'),
        ALARM_RECEIVER_KT(packageName),
        'utf8'
      );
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
