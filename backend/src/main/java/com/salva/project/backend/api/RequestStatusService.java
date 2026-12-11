package com.salva.project.backend.api;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.RequestStatusPayload;
import com.salva.project.backend.domain.RequestStatus;
import com.salva.project.backend.domain.StatusKind;
import com.salva.project.backend.repository.RequestStatusRepository;
import com.salva.project.backend.repository.TransportRequestRepository;

@Service
public class RequestStatusService {

	private static final Set<String> TONES = Set.of("ok", "warn", "bad", "info", "neutral");

	private final RequestStatusRepository repository;
	private final TransportRequestRepository requestRepository;

	public RequestStatusService(RequestStatusRepository repository, TransportRequestRepository requestRepository) {
		this.repository = repository;
		this.requestRepository = requestRepository;
	}

	/* ---------- CRUD ---------- */

	@Transactional(readOnly = true)
	public List<RequestStatusPayload> findAll() {
		Map<String, Long> usage = new HashMap<>();
		for (Object[] row : requestRepository.countGroupedByStatus()) {
			usage.put((String) row[0], (Long) row[1]);
		}
		return repository.findAllByOrderBySortOrderAscIdAsc().stream()
			.map(status -> toPayload(status, usage.getOrDefault(status.getCode(), 0L)))
			.toList();
	}

	@Transactional
	public RequestStatusPayload create(RequestStatusPayload payload) {
		RequestStatus entity = new RequestStatus();
		entity.setCode(uniqueCode(requireLabel(payload)));
		entity.setSortOrder(nextSortOrder());
		apply(entity, payload);
		return toPayload(repository.save(entity), 0L);
	}

	@Transactional
	public RequestStatusPayload update(Long id, RequestStatusPayload payload) {
		RequestStatus entity = get(id);
		boolean wasActiveDone = entity.isActive() && entity.getKind() == StatusKind.DONE;
		apply(entity, payload);
		if (wasActiveDone && !(entity.isActive() && entity.getKind() == StatusKind.DONE)) {
			requireAnotherActiveDone(entity.getId());
		}
		RequestStatus saved = repository.save(entity);
		return toPayload(saved, requestRepository.countByStatus(saved.getCode()));
	}

	@Transactional
	public void delete(Long id) {
		RequestStatus entity = get(id);
		long usage = requestRepository.countByStatus(entity.getCode());
		if (usage > 0) {
			throw new ResponseStatusException(HttpStatus.CONFLICT,
				"Este status está em uso por " + usage + " solicitação(ões). Desative-o em vez de excluir, "
					+ "ou mude o status dessas solicitações antes.");
		}
		if (entity.isActive() && entity.getKind() == StatusKind.DONE) {
			requireAnotherActiveDone(entity.getId());
		}
		repository.delete(entity);
	}

	/** Saves a new display order: ids in the order they should appear. */
	@Transactional
	public List<RequestStatusPayload> reorder(List<Long> ids) {
		Map<Long, RequestStatus> byId = new HashMap<>();
		repository.findAll().forEach(status -> byId.put(status.getId(), status));
		int order = 10;
		for (Long id : ids) {
			RequestStatus status = byId.remove(id);
			if (status != null) {
				status.setSortOrder(order);
				order += 10;
			}
		}
		// anything not listed keeps its relative order after the listed ones
		for (RequestStatus status : byId.values()) {
			status.setSortOrder(order);
			order += 10;
		}
		return findAll();
	}

	/* ---------- used by requests and the CSV import ---------- */

	/** Status for a new client request: the first active "open" one (or the first active). */
	@Transactional(readOnly = true)
	public String defaultOpenCode() {
		List<RequestStatus> active = repository.findAllByOrderBySortOrderAscIdAsc().stream().filter(RequestStatus::isActive).toList();
		return active.stream().filter(s -> s.getKind() == StatusKind.OPEN).findFirst()
			.or(() -> active.stream().findFirst())
			.map(RequestStatus::getCode)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "Nenhum status ativo cadastrado."));
	}

	/**
	 * Checks a status code before it is saved on a request. An inactive status is still accepted
	 * when the request already had it, so old records can be edited without changing their status.
	 */
	@Transactional(readOnly = true)
	public void validateForRequest(String code, String currentCode) {
		if (code == null || code.isBlank()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Escolha um status.");
		}
		RequestStatus status = repository.findByCode(code)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Status desconhecido: " + code));
		if (!status.isActive() && !code.equals(currentCode)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
				"O status \"" + status.getLabel() + "\" está desativado. Escolha outro.");
		}
	}

	/** Maps a spreadsheet value to a status by its import aliases or label. Empty when nothing matches. */
	@Transactional(readOnly = true)
	public Optional<RequestStatus> resolveImportValue(String value) {
		String wanted = normalize(value);
		if (wanted.isEmpty()) {
			return Optional.empty();
		}
		List<RequestStatus> all = repository.findAllByOrderBySortOrderAscIdAsc();
		for (RequestStatus status : all) {
			if (aliases(status).stream().anyMatch(alias -> normalize(alias).equals(wanted))) {
				return Optional.of(status);
			}
		}
		return all.stream().filter(status -> normalize(status.getLabel()).equals(wanted)).findFirst();
	}

	/** First active "done" status; used for blank or unrecognised spreadsheet values. */
	@Transactional(readOnly = true)
	public RequestStatus defaultDoneStatus() {
		return repository.findAllByOrderBySortOrderAscIdAsc().stream()
			.filter(status -> status.isActive() && status.getKind() == StatusKind.DONE)
			.findFirst()
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "Nenhum status ativo do tipo Concluído."));
	}

	/* ---------- helpers ---------- */

	private void apply(RequestStatus entity, RequestStatusPayload payload) {
		String label = requireLabel(payload);
		boolean labelTaken = repository.findAll().stream()
			.anyMatch(other -> !other.getId().equals(entity.getId()) && normalize(other.getLabel()).equals(normalize(label)));
		if (labelTaken) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Já existe um status chamado \"" + label + "\".");
		}
		if (payload.kind() == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Escolha o tipo do status.");
		}
		String tone = payload.tone() == null ? "neutral" : payload.tone().trim().toLowerCase(Locale.ROOT);
		if (!TONES.contains(tone)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cor inválida: " + payload.tone());
		}

		List<String> aliases = cleanAliases(payload.importAliases());
		for (RequestStatus other : repository.findAll()) {
			if (other.getId().equals(entity.getId())) {
				continue;
			}
			for (String alias : aliases(other)) {
				if (aliases.stream().anyMatch(mine -> normalize(mine).equals(normalize(alias)))) {
					throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
						"O valor de planilha \"" + alias + "\" já está ligado ao status \"" + other.getLabel() + "\".");
				}
			}
		}

		entity.setLabel(label);
		entity.setKind(payload.kind());
		entity.setTone(tone);
		entity.setActive(payload.active() == null || payload.active());
		entity.setImportAliases(aliases.isEmpty() ? null : String.join("\n", aliases));
	}

	private RequestStatus get(Long id) {
		return repository.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Status não encontrado."));
	}

	private void requireAnotherActiveDone(Long exceptId) {
		boolean another = repository.findAll().stream()
			.anyMatch(s -> !s.getId().equals(exceptId) && s.isActive() && s.getKind() == StatusKind.DONE);
		if (!another) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
				"É preciso manter pelo menos um status ativo do tipo Concluído.");
		}
	}

	private static String requireLabel(RequestStatusPayload payload) {
		String label = payload.label() == null ? "" : payload.label().trim();
		if (label.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o nome do status.");
		}
		if (label.length() > 100) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "O nome pode ter no máximo 100 caracteres.");
		}
		return label;
	}

	private int nextSortOrder() {
		return repository.findAll().stream().mapToInt(RequestStatus::getSortOrder).max().orElse(0) + 10;
	}

	/** "NF pendente (tutor)" -> "NF_PENDENTE_TUTOR", with a numeric suffix if taken. */
	private String uniqueCode(String label) {
		String base = Normalizer.normalize(label, Normalizer.Form.NFD)
			.replaceAll("\\p{M}", "")
			.toUpperCase(Locale.ROOT)
			.replaceAll("[^A-Z0-9]+", "_")
			.replaceAll("^_|_$", "");
		if (base.isEmpty()) {
			base = "STATUS";
		}
		if (base.length() > 56) {
			base = base.substring(0, 56);
		}
		String code = base;
		for (int i = 2; repository.existsByCode(code); i++) {
			code = base + "_" + i;
		}
		return code;
	}

	private static List<String> cleanAliases(List<String> aliases) {
		if (aliases == null) {
			return List.of();
		}
		Set<String> seen = new LinkedHashSet<>();
		List<String> result = new ArrayList<>();
		for (String alias : aliases) {
			String trimmed = alias == null ? "" : alias.trim();
			if (!trimmed.isEmpty() && seen.add(normalize(trimmed))) {
				result.add(trimmed);
			}
		}
		return result;
	}

	private static List<String> aliases(RequestStatus status) {
		if (status.getImportAliases() == null || status.getImportAliases().isBlank()) {
			return List.of();
		}
		return Arrays.stream(status.getImportAliases().split("\n")).map(String::trim).filter(s -> !s.isEmpty()).toList();
	}

	/** Case-, accent- and spacing-insensitive form used for matching spreadsheet values. */
	static String normalize(String value) {
		if (value == null) {
			return "";
		}
		return Normalizer.normalize(value, Normalizer.Form.NFD)
			.replaceAll("\\p{M}", "")
			.toLowerCase(Locale.ROOT)
			.replaceAll("\\s+", " ")
			.trim();
	}

	private RequestStatusPayload toPayload(RequestStatus status, long usage) {
		return new RequestStatusPayload(
			status.getId(),
			status.getCode(),
			status.getLabel(),
			status.getKind(),
			status.getTone(),
			status.getSortOrder(),
			status.isActive(),
			aliases(status),
			usage
		);
	}
}
