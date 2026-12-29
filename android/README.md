# School Management Android app

This is a native Kotlin Android client for the existing School Management backend. It currently supports staff sign-in and viewing the student directory. The server enforces the same permissions as the web app, so student directory access requires an admin or teacher account.

## Run

Open the `android` directory in Android Studio and run the `app` configuration on an emulator. The default API URL points to the backend on the host machine at `http://10.0.2.2:5000/api/`.

For a different backend URL, set the Gradle project property:

```shell
cd android
./gradlew assembleDebug -PschoolApiBaseUrl=https://school.example.com/api/
```

For a physical device, use a backend host address reachable from the device. Debug builds permit cleartext HTTP for local development; release builds require HTTPS.
