package expo.modules.vgtabmuscriptor

import android.net.Uri
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

object FileHasher {
  fun sha256Hex(fileUri: String): String {
    val path = if (fileUri.startsWith("file://")) {
      Uri.parse(fileUri).path ?: fileUri
    } else {
      fileUri
    }
    val file = File(path)
    if (!file.exists()) {
      throw IllegalArgumentException("File does not exist for SHA-256 verification: $path")
    }
    val digest = MessageDigest.getInstance("SHA-256")
    val buf = ByteArray(1024 * 1024) // 1 MB streaming buffer
    FileInputStream(file).use { input ->
      while (true) {
        val read = input.read(buf)
        if (read <= 0) break
        digest.update(buf, 0, read)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }
}
