package com.salva.project.backend.api;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.domain.BlockedDate;
import com.salva.project.backend.repository.BlockedDateRepository;

/**
 * Days blocked on the calendar: clients cannot ask for a transport on them. The team can still
 * schedule (or approve) one there on purpose.
 */
@Service
public class BlockedDateService {

	/** The reason is internal: clients get the day only. */
	public record BlockedDatePayload(LocalDate day, String reason, String createdBy) {
	}

	private final BlockedDateRepository repository;

	public BlockedDateService(BlockedDateRepository repository) {
		this.repository = repository;
	}

	@Transactional(readOnly = true)
	public List<BlockedDatePayload> list(LocalDate from, LocalDate to, Viewer viewer) {
		if (ChronoUnit.DAYS.between(from, to) > 400) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Período muito longo.");
		}
		return repository.findByDayBetweenOrderByDay(from, to).stream()
			.map(b -> viewer.staff()
				? new BlockedDatePayload(b.getDay(), b.getReason(), b.getCreatedBy())
				: new BlockedDatePayload(b.getDay(), null, null))
			.toList();
	}

	@Transactional(readOnly = true)
	public boolean isBlocked(LocalDate day) {
		return repository.existsById(day);
	}

	@Transactional
	public BlockedDatePayload block(LocalDate day, String reason, Viewer viewer) {
		requireManager(viewer);
		BlockedDate blocked = repository.findById(day).orElseGet(BlockedDate::new);
		blocked.setDay(day);
		blocked.setReason(TransportRequestService.blankToNull(reason, 200));
		blocked.setCreatedBy(viewer.email());
		repository.save(blocked);
		return new BlockedDatePayload(blocked.getDay(), blocked.getReason(), blocked.getCreatedBy());
	}

	@Transactional
	public void unblock(LocalDate day, Viewer viewer) {
		requireManager(viewer);
		repository.deleteById(day);
	}

	private static void requireManager(Viewer viewer) {
		if (!viewer.editsEverything()) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Só a administração bloqueia datas.");
		}
	}
}
