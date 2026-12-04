package com.salva.project.backend.api;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Online H2 backups: BACKUP TO writes a consistent zip of the database while the app keeps running.
 * Runs nightly, and also at startup when the newest backup is stale (the host PC is often off at night).
 * Keeps the newest {@code app.backup.keep} files and deletes older ones.
 */
@Service
public class BackupService {

	private static final Logger logger = LoggerFactory.getLogger(BackupService.class);
	private static final String PREFIX = "salva-backup-";
	private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss");
	private static final Duration STALE_AFTER = Duration.ofHours(20);

	private final JdbcTemplate jdbcTemplate;
	private final Path backupDir;
	private final int keep;
	private final ZoneId zone;

	public BackupService(
		JdbcTemplate jdbcTemplate,
		@Value("${app.backup.dir:/backups}") String backupDir,
		@Value("${app.backup.keep:14}") int keep,
		@Value("${app.backup.zone:America/Sao_Paulo}") String zone
	) {
		this.jdbcTemplate = jdbcTemplate;
		this.backupDir = Path.of(backupDir);
		this.keep = Math.max(1, keep);
		this.zone = ZoneId.of(zone);
	}

	public record BackupFile(String name, long sizeBytes, Instant createdAt) {
	}

	@Scheduled(cron = "${app.backup.cron:0 0 3 * * *}", zone = "${app.backup.zone:America/Sao_Paulo}")
	public void nightlyBackup() {
		runSafely("nightly");
	}

	@EventListener(ApplicationReadyEvent.class)
	public void backupOnStartupIfStale() {
		boolean stale = list().stream().findFirst()
			.map(latest -> latest.createdAt().isBefore(Instant.now().minus(STALE_AFTER)))
			.orElse(true);
		if (stale) {
			runSafely("startup (last backup missing or older than 20h)");
		}
	}

	/** Creates a backup now and prunes old ones. Throws if the backup fails. */
	public synchronized BackupFile createBackup() {
		try {
			Files.createDirectories(backupDir);
			String name = PREFIX + STAMP.format(Instant.now().atZone(zone)) + ".zip";
			Path target = backupDir.resolve(name).toAbsolutePath();
			// path is built from a fixed directory and a timestamp, never from user input
			jdbcTemplate.execute("BACKUP TO '" + target.toString().replace("'", "''") + "'");
			prune();
			BackupFile file = toBackupFile(target);
			logger.info("Database backup created: {} ({} bytes)", file.name(), file.sizeBytes());
			return file;
		} catch (IOException e) {
			throw new UncheckedIOException("Could not write backup to " + backupDir, e);
		}
	}

	/** Backups, newest first. */
	public List<BackupFile> list() {
		if (!Files.isDirectory(backupDir)) {
			return List.of();
		}
		try (Stream<Path> files = Files.list(backupDir)) {
			return files
				.filter(path -> path.getFileName().toString().startsWith(PREFIX))
				.map(this::toBackupFile)
				.sorted(Comparator.comparing(BackupFile::createdAt).reversed())
				.toList();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private void prune() throws IOException {
		List<BackupFile> backups = list();
		for (BackupFile old : backups.subList(Math.min(keep, backups.size()), backups.size())) {
			Files.deleteIfExists(backupDir.resolve(old.name()));
			logger.info("Pruned old backup {}", old.name());
		}
	}

	private void runSafely(String reason) {
		try {
			logger.info("Running database backup: {}", reason);
			createBackup();
		} catch (RuntimeException e) {
			logger.error("Database backup FAILED ({}): {}", reason, e.getMessage(), e);
		}
	}

	private BackupFile toBackupFile(Path path) {
		try {
			return new BackupFile(
				path.getFileName().toString(),
				Files.size(path),
				Files.getLastModifiedTime(path).toInstant());
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}
}
