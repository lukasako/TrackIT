const { withAndroidManifest } = require("expo/config-plugins");

module.exports = function withNotificationMetadata(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    const application = manifest.application?.[0];
    const replacements = {
      "com.google.firebase.messaging.default_notification_channel_id":
        "android:value",
      "com.google.firebase.messaging.default_notification_color":
        "android:resource",
    };
    for (const entry of application?.["meta-data"] ?? []) {
      const replacement = replacements[entry.$["android:name"]];
      if (replacement) {
        const attributes = new Set(
          (entry.$["tools:replace"] ?? "").split(",").filter(Boolean),
        );
        attributes.add(replacement);
        entry.$["tools:replace"] = [...attributes].join(",");
      }
    }
    return config;
  });
};
