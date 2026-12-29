package com.schoolmanagement.mobile

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

private val navy = Color.rgb(15, 23, 42)
private val slate = Color.rgb(71, 85, 105)
private val blue = Color.rgb(37, 99, 235)
private val surface = Color.rgb(248, 250, 252)

data class Student(
    val name: String,
    val admissionNumber: String,
    val className: String,
    val sectionName: String,
    val rollNumber: String,
) {
    companion object {
        fun fromJson(json: JSONObject) = Student(
            name = json.optString("student_name", "Student"),
            admissionNumber = json.optString("admission_number", "No admission number"),
            className = json.optString("class_name"),
            sectionName = json.optString("section_name"),
            rollNumber = json.optString("roll_number"),
        )
    }
}

private class ApiException(message: String, val statusCode: Int? = null) : IOException(message)

private object SchoolApi {
    private val baseUrl = BuildConfig.API_BASE_URL.trimEnd('/') + "/"

    fun login(email: String, password: String): Pair<String, String> {
        val data = request("auth/login", body = JSONObject()
            .put("email", email)
            .put("password", password)) as? JSONObject
            ?: throw ApiException("The server returned an invalid login response.")
        val token = data.optString("token")
        val name = data.optJSONObject("user")?.optString("name").orEmpty()
        if (token.isBlank()) throw ApiException("The server did not return a login token.")
        return token to name
    }

    fun students(token: String): List<Student> {
        val data = request("students", token = token) as? JSONArray
            ?: throw ApiException("The server returned an invalid student list.")
        return (0 until data.length()).mapNotNull { index ->
            data.optJSONObject(index)?.let { Student.fromJson(it) }
        }
    }

    private fun request(
        path: String,
        token: String? = null,
        body: JSONObject? = null,
    ): Any {
        val connection = (URL(baseUrl + path).openConnection() as HttpURLConnection).apply {
            requestMethod = if (body == null) "GET" else "POST"
            connectTimeout = 12_000
            readTimeout = 12_000
            setRequestProperty("Accept", "application/json")
            token?.let { setRequestProperty("Authorization", "Bearer $it") }
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }

        try {
            if (body != null) {
                connection.outputStream.bufferedWriter(Charsets.UTF_8).use { it.write(body.toString()) }
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val responseText = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            val response = try {
                JSONObject(responseText)
            } catch (_: Exception) {
                throw ApiException("The server returned an unreadable response.", status)
            }
            if (status !in 200..299 || !response.optBoolean("success")) {
                throw ApiException(
                    response.optString("message").ifBlank { "Request failed ($status)." },
                    status,
                )
            }
            return response.opt("data") ?: JSONObject()
        } finally {
            connection.disconnect()
        }
    }
}

class MainActivity : Activity() {
    private val preferences by lazy { getSharedPreferences("school_management", MODE_PRIVATE) }
    private var token: String? = null
    private lateinit var root: LinearLayout
    private var busy = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = surface
        window.navigationBarColor = Color.WHITE
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        token = preferences.getString("token", null)
        if (token == null) showLogin() else loadStudents()
    }

    private fun showLogin(error: String? = null) {
        val content = newScreen()
        content.gravity = Gravity.CENTER_VERTICAL
        content.setPadding(dp(28), dp(28), dp(28), dp(28))
        content.addView(label("SCHOOL MANAGEMENT", 13, blue, true))
        content.addView(label("Welcome back", 30, navy, true).withTopMargin(8))
        content.addView(label("Sign in with your school account.", 16, slate).withTopMargin(8))

        val email = input("Email address", android.text.InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
        val password = input("Password", android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD)
        content.addView(email.withTopMargin(30))
        content.addView(password.withTopMargin(12))
        val message = label(error.orEmpty(), 14, Color.rgb(185, 28, 28)).withTopMargin(14)
        content.addView(message)
        val signIn = button("Sign in")
        content.addView(signIn.withTopMargin(16))
        signIn.setOnClickListener {
            val emailValue = email.text.toString().trim()
            val passwordValue = password.text.toString()
            if (emailValue.isBlank() || passwordValue.isBlank()) {
                message.text = "Enter both your email and password."
                return@setOnClickListener
            }
            hideKeyboard()
            runRequest(signIn, message, {
                SchoolApi.login(emailValue, passwordValue)
            }) { (newToken, name) ->
                preferences.edit().putString("token", newToken).putString("name", name).apply()
                token = newToken
                loadStudents()
            }
        }
    }

    private fun loadStudents(errorTarget: TextView? = null, reloadButton: Button? = null) {
        showLoading()
        runRequest(
            reloadButton,
            errorTarget,
            { SchoolApi.students(token.orEmpty()) },
            onError = { error ->
                if ((error as? ApiException)?.statusCode == 401) {
                    clearSession()
                    showLogin("Your session expired. Please sign in again.")
                } else {
                    showStudents(emptyList(), error.message ?: "Could not load students.")
                }
            }
        ) { students ->
            showStudents(students)
        }
    }

    private fun showStudents(students: List<Student>, error: String? = null) {
        val content = newScreen()
        content.setPadding(dp(22), dp(24), dp(22), dp(24))
        val topRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val heading = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        heading.addView(label("School Management", 24, navy, true))
        val name = preferences.getString("name", "").orEmpty()
        heading.addView(label(if (name.isBlank()) "Students" else "Hello, $name", 14, slate).withTopMargin(4))
        topRow.addView(heading, LinearLayout.LayoutParams(0, -2, 1f))
        val logout = button("Log out", outlined = true)
        topRow.addView(logout)
        logout.setOnClickListener {
            clearSession()
            showLogin()
        }
        content.addView(topRow)

        val summary = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(16), dp(18), dp(16))
            setBackgroundColor(Color.WHITE)
        }
        summary.addView(label("STUDENT DIRECTORY", 12, blue, true))
        summary.addView(label("${students.size} students", 25, navy, true).withTopMargin(5))
        content.addView(summary.withTopMargin(26))

        if (!error.isNullOrBlank()) {
            content.addView(label(error, 14, Color.rgb(185, 28, 28)).withTopMargin(16))
        }
        if (students.isEmpty() && error == null) {
            content.addView(label("No students to show yet.", 16, slate).withTopMargin(24))
        } else {
            students.forEach { student ->
                val card = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(16), dp(14), dp(16), dp(14))
                    setBackgroundColor(Color.WHITE)
                }
                card.addView(label(student.name, 17, navy, true))
                card.addView(label(student.admissionNumber, 13, slate).withTopMargin(5))
                val details = listOfNotNull(
                    student.className.takeIf(String::isNotBlank),
                    student.sectionName.takeIf(String::isNotBlank)?.let { "Section $it" },
                    student.rollNumber.takeIf(String::isNotBlank)?.let { "Roll $it" },
                ).joinToString("  •  ")
                if (details.isNotBlank()) card.addView(label(details, 13, slate).withTopMargin(8))
                content.addView(card.withTopMargin(10))
            }
        }

        val refresh = button("Refresh students", outlined = true)
        content.addView(refresh.withTopMargin(20))
        refresh.setOnClickListener { loadStudents() }
    }

    private fun showLoading() {
        val content = newScreen()
        content.gravity = Gravity.CENTER
        content.addView(ProgressBar(this))
        content.addView(label("Loading school data…", 15, slate).withTopMargin(14))
    }

    private fun <T> runRequest(
        button: Button?,
        message: TextView?,
        request: () -> T,
        onError: (Exception) -> Unit = { error ->
            message?.text = error.message ?: "Could not connect to the school server."
            button?.isEnabled = true
        },
        onSuccess: (T) -> Unit,
    ) {
        if (busy) return
        busy = true
        button?.isEnabled = false
        message?.text = ""
        Thread {
            try {
                val result = request()
                runOnUiThread {
                    if (!isFinishing && !isDestroyed) {
                        busy = false
                        onSuccess(result)
                    }
                }
            } catch (error: Exception) {
                runOnUiThread {
                    if (!isFinishing && !isDestroyed) {
                        busy = false
                        onError(error)
                    }
                }
            }
        }.start()
    }

    private fun clearSession() {
        preferences.edit().remove("token").remove("name").apply()
        token = null
    }

    private fun newScreen(): LinearLayout {
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(surface)
        }
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            addView(root)
        }
        setContentView(scroll)
        return root
    }

    private fun input(hintText: String, inputType: Int) = EditText(this).apply {
        hint = hintText
        setSingleLine(true)
        this.inputType = inputType or android.text.InputType.TYPE_CLASS_TEXT
        textSize = 16f
        setPadding(dp(14), dp(13), dp(14), dp(13))
        setBackgroundColor(Color.WHITE)
    }

    private fun button(text: String, outlined: Boolean = false) = Button(this).apply {
        this.text = text
        textSize = 14f
        isAllCaps = false
        setTextColor(if (outlined) blue else Color.WHITE)
        setBackgroundColor(if (outlined) Color.WHITE else blue)
    }

    private fun label(
        text: String,
        size: Int,
        color: Int,
        bold: Boolean = false,
    ) = TextView(this).apply {
        this.text = text
        textSize = size.toFloat()
        setTextColor(color)
        if (bold) setTypeface(typeface, Typeface.BOLD)
    }

    private fun View.withTopMargin(value: Int): View =
        apply { layoutParams = LinearLayout.LayoutParams(-1, -2).also { it.topMargin = dp(value) } }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun hideKeyboard() {
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
            .hideSoftInputFromWindow(currentFocus?.windowToken, 0)
    }
}
