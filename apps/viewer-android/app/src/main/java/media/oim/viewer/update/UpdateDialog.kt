/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.update

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import media.oim.viewer.R

@Composable
fun UpdateDialog(release: AppRelease, current: String, onDismiss: () -> Unit) {
    val uri = LocalUriHandler.current
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.update_title)) },
        text = {
            Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())) {
                Text("$current → ${release.version}", color = muted, fontFamily = FontFamily.Monospace)
                Text("v${release.version}   ${release.date}", color = muted, fontFamily = FontFamily.Monospace,
                    style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 14.dp))
                Text(release.title, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.padding(top = 4.dp, bottom = 8.dp))
                // GitHub's notes: "- " lines become bullets, "#" lines headings.
                release.notes.lines().map { it.trimEnd() }.filter { it.isNotEmpty() }.forEach { line ->
                    if (line.startsWith("#")) {
                        Text(line.trimStart('#', ' ').uppercase(), color = MaterialTheme.colorScheme.tertiary,
                            fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium,
                            modifier = Modifier.padding(top = 10.dp, bottom = 4.dp))
                    } else {
                        val bullet = line.startsWith("- ") || line.startsWith("* ")
                        Row(Modifier.padding(vertical = 3.dp)) {
                            if (bullet) Text("•  ", color = muted)
                            Text((if (bullet) line.drop(2) else line).replace("**", "").replace("`", ""))
                        }
                    }
                }
            }
        },
        confirmButton = {
            // The release page, not the asset: a download started from the app hung on some phones.
            Button(onClick = { onDismiss(); uri.openUri(release.pageUrl) }) {
                Text(stringResource(R.string.update_download))
            }
        },
        dismissButton = {
            Row {
                TextButton(onClick = onDismiss) { Text(stringResource(R.string.update_later)) }
                TextButton(onClick = { uri.openUri(release.pageUrl) }) { Text("GitHub") }
            }
        },
    )
}
