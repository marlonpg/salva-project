package com.salva.project.backend.api;

import java.io.IOException;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.domain.Invoice;
import com.salva.project.backend.domain.InvoiceFile;
import com.salva.project.backend.domain.Notification;
import com.salva.project.backend.domain.Person;
import com.salva.project.backend.domain.RequestStatus;
import com.salva.project.backend.domain.StatusKind;
import com.salva.project.backend.domain.TransportRequest;
import com.salva.project.backend.domain.TransportRequestTeam;
import com.salva.project.backend.repository.InvoiceFileInfo;
import com.salva.project.backend.repository.InvoiceFileRepository;
import com.salva.project.backend.repository.InvoiceRepository;
import com.salva.project.backend.repository.NotificationRepository;
import com.salva.project.backend.repository.RequestStatusRepository;
import com.salva.project.backend.repository.TransportRequestRepository;
import com.salva.project.backend.repository.TransportRequestTeamRepository;

/**
 * Notas fiscais. On the first day of each month the previous month is prepared: every team member
 * paid for transports in that month gets an invoice to collect and a request e-mail waiting for an
 * admin's approval (Notificações). Invoices we issue to clients are recorded per request.
 */
@Service
public class InvoiceService {

	static final Locale PT_BR = Locale.of("pt", "BR");
	private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
	private static final long MAX_FILE_BYTES = 10L * 1024 * 1024;

	private final InvoiceRepository invoices;
	private final InvoiceFileRepository files;
	private final NotificationRepository notifications;
	private final TransportRequestTeamRepository teams;
	private final TransportRequestRepository requests;
	private final RequestStatusRepository statuses;
	private final JdbcTemplate jdbc;
	private final ZoneId zone;
	private final String companyCnpj;

	public InvoiceService(InvoiceRepository invoices, InvoiceFileRepository files, NotificationRepository notifications,
			TransportRequestTeamRepository teams, TransportRequestRepository requests, RequestStatusRepository statuses,
			JdbcTemplate jdbc, @Value("${app.invoices.zone:America/Sao_Paulo}") String zone,
			@Value("${app.company.cnpj:}") String companyCnpj) {
		this.invoices = invoices;
		this.files = files;
		this.notifications = notifications;
		this.teams = teams;
		this.requests = requests;
		this.statuses = statuses;
		this.jdbc = jdbc;
		this.zone = ZoneId.of(zone);
		this.companyCnpj = companyCnpj == null ? "" : companyCnpj.trim();
	}

	// ---- payloads -------------------------------------------------------------------------

	public record FilePayload(Long id, String fileName, String contentType, long sizeBytes, Instant uploadedAt) {
	}

	public record InvoicePayload(Long id, String direction, String status, Long personId, String personName,
			Long requestId, String requestDescription, LocalDate requestServiceDate, LocalDate periodStart,
			LocalDate periodEnd, int transportCount, BigDecimal amount, String number, LocalDate issuedOn,
			String notes, String notificationStatus, List<FilePayload> files) {
	}

	public record InvoiceUpdate(String status, String number, LocalDate issuedOn, BigDecimal amount, String notes) {
	}

	public record PrepareResult(String month, int created, int alreadyPrepared, int withoutEmail, long unlinkedRows) {
	}

	public record ClientPending(Long requestId, LocalDate serviceDate, String description, String requester,
			BigDecimal amount, String statusCode, String statusLabel) {
	}

	public record ClientIssue(Long requestId, String number, LocalDate issuedOn, BigDecimal amount, String notes,
			String newStatus) {
	}

	// ---- monthly preparation --------------------------------------------------------------

	/** Whether a month was already prepared (by hand or automatically). */
	public boolean prepared(YearMonth month) {
		Integer done = jdbc.queryForObject("SELECT COUNT(*) FROM invoice_batch WHERE period_start = ?", Integer.class,
			month.atDay(1));
		return done != null && done > 0;
	}

	public YearMonth lastClosedMonth() {
		return YearMonth.now(zone).minusMonths(1);
	}

	/** Prepares a month; people already prepared for it are left as they are. */
	@Transactional
	public PrepareResult prepare(YearMonth month) {
		if (month.isAfter(lastClosedMonth())) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Só é possível preparar meses já encerrados.");
		}
		LocalDate start = month.atDay(1);
		LocalDate end = month.atEndOfMonth();

		Map<Long, List<TransportRequestTeam>> byPerson = new LinkedHashMap<>();
		teams.findLinkedInPeriod(start, end).stream()
			.sorted(Comparator.comparing(t -> t.getPerson().getName().toLowerCase(PT_BR)))
			.forEach(t -> byPerson.computeIfAbsent(t.getPerson().getId(), k -> new ArrayList<>()).add(t));

		int created = 0;
		int already = 0;
		int withoutEmail = 0;
		for (List<TransportRequestTeam> rows : byPerson.values()) {
			Person person = rows.get(0).getPerson();
			BigDecimal total = rows.stream().map(TransportRequestTeam::getAmount)
				.filter(a -> a != null).reduce(BigDecimal.ZERO, BigDecimal::add);
			if (total.signum() <= 0) {
				continue;
			}
			if (invoices.findTeamInvoice(person.getId(), start).isPresent()) {
				already++;
				continue;
			}
			int count = (int) rows.stream().map(t -> t.getTransportRequest().getId()).distinct().count();

			Invoice invoice = new Invoice();
			invoice.setDirection(Invoice.Direction.FROM_TEAM);
			invoice.setStatus(Invoice.Status.PENDING);
			invoice.setPerson(person);
			invoice.setPersonName(person.getName());
			invoice.setPeriodStart(start);
			invoice.setPeriodEnd(end);
			invoice.setTransportCount(count);
			invoice.setAmount(total);
			invoices.save(invoice);

			Notification notification = new Notification();
			notification.setKind(Notification.Kind.INVOICE_REQUEST);
			notification.setChannel(Notification.Channel.EMAIL);
			notification.setPerson(person);
			notification.setInvoice(invoice);
			notification.setRecipientName(person.getName());
			notification.setRecipient(person.getEmail() == null ? "" : person.getEmail().trim());
			notification.setSubject("Nota fiscal - serviços de " + monthName(month) + "/" + month.getYear());
			notification.setBody(requestBody(person.getName(), month, count, total));
			notifications.save(notification);

			if (notification.getRecipient().isEmpty()) {
				withoutEmail++;
			}
			created++;
		}

		jdbc.update("MERGE INTO invoice_batch (period_start, generated_at) KEY (period_start) VALUES (?, ?)",
			start, java.sql.Timestamp.from(Instant.now()));
		return new PrepareResult(month.toString(), created, already, withoutEmail, teams.countUnlinkedInPeriod(start, end));
	}

	String requestBody(String fullName, YearMonth month, int count, BigDecimal total) {
		String firstName = fullName == null ? "" : fullName.trim().split("\\s+")[0];
		String value = money(total);
		String cnpj = companyCnpj.isEmpty() ? "" : " (" + companyCnpj + ")";
		return "Olá, " + firstName + "! Tudo bem?\n\n"
			+ "Estamos realizando o fechamento dos serviços de " + monthName(month) + ".\n"
			+ "Identificamos os seguintes serviços realizados por você:\n\n"
			+ "Quantidade de transportes: " + count + "\n"
			+ "Valor total dos serviços: " + value + "\n"
			+ "Período: " + month.atDay(1).format(DATE) + " a " + month.atEndOfMonth().format(DATE) + "\n\n"
			+ "Solicitamos, por gentileza, a emissão da nota fiscal de prestação de serviços contra o nosso CNPJ"
			+ cnpj + ", no valor de " + value + ".\n\n"
			+ "Após a emissão, pedimos que encaminhe o PDF e o XML da nota fiscal respondendo a este e-mail.\n\n"
			+ "Obrigado!\n"
			+ "Equipe Salva.";
	}

	static String monthName(YearMonth month) {
		return month.getMonth().getDisplayName(TextStyle.FULL_STANDALONE, PT_BR).toLowerCase(PT_BR);
	}

	static String money(BigDecimal value) {
		return NumberFormat.getCurrencyInstance(PT_BR).format(value).replace(' ', ' ').replace(' ', ' ');
	}

	// ---- invoices -------------------------------------------------------------------------

	@Transactional(readOnly = true)
	public List<InvoicePayload> list(Invoice.Direction direction) {
		List<Invoice> found = invoices.findByDirection(direction);
		if (found.isEmpty()) {
			return List.of();
		}
		Set<Long> ids = found.stream().map(Invoice::getId).collect(Collectors.toSet());
		Map<Long, List<FilePayload>> filesByInvoice = files.infoFor(ids).stream().collect(Collectors.groupingBy(
			InvoiceFileInfo::invoiceId,
			Collectors.mapping(f -> new FilePayload(f.id(), f.fileName(), f.contentType(), f.sizeBytes(), f.uploadedAt()),
				Collectors.toList())));
		Map<Long, String> notificationStatus = new LinkedHashMap<>();
		notifications.findAllNewestFirst().forEach(n -> {
			if (n.getInvoice() != null) {
				notificationStatus.putIfAbsent(n.getInvoice().getId(), n.getStatus().name());
			}
		});
		return found.stream().map(i -> toPayload(i, filesByInvoice.getOrDefault(i.getId(), List.of()),
			notificationStatus.get(i.getId()))).toList();
	}

	private static InvoicePayload toPayload(Invoice i, List<FilePayload> fileList, String notificationStatus) {
		TransportRequest request = i.getTransportRequest();
		return new InvoicePayload(i.getId(), i.getDirection().name(), i.getStatus().name(),
			i.getPerson() == null ? null : i.getPerson().getId(), i.getPersonName(),
			request == null ? null : request.getId(), request == null ? null : request.getDescription(),
			request == null ? null : request.getServiceDate(), i.getPeriodStart(), i.getPeriodEnd(),
			i.getTransportCount(), i.getAmount(), i.getNumber(), i.getIssuedOn(), i.getNotes(), notificationStatus,
			fileList);
	}

	@Transactional
	public void update(Long id, InvoiceUpdate update) {
		Invoice invoice = get(id);
		if (update.status() != null && !update.status().isBlank()) {
			Invoice.Status status = parseStatus(update.status());
			boolean allowed = invoice.getDirection() == Invoice.Direction.TO_CLIENT
				? status == Invoice.Status.ISSUED
				: status != Invoice.Status.ISSUED;
			if (!allowed) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Situação inválida para esta nota.");
			}
			invoice.setStatus(status);
		}
		invoice.setNumber(blankToNull(update.number(), 64));
		invoice.setIssuedOn(update.issuedOn());
		if (update.amount() != null) {
			if (update.amount().signum() < 0) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "O valor não pode ser negativo.");
			}
			invoice.setAmount(update.amount());
		}
		invoice.setNotes(blankToNull(update.notes(), 1000));
	}

	/** Removes an invoice record; its files go with it, its messages stay in Notificações. */
	@Transactional
	public void delete(Long id) {
		Invoice invoice = get(id);
		notifications.findByInvoice(invoice).forEach(n -> {
			n.setInvoice(null);
			if (n.getStatus() == Notification.Status.PENDING) {
				n.setStatus(Notification.Status.DISCARDED);
			}
		});
		invoices.delete(invoice);
	}

	@Transactional
	public FilePayload addFile(Long id, MultipartFile upload) {
		Invoice invoice = get(id);
		if (upload == null || upload.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Escolha um arquivo.");
		}
		if (upload.getSize() > MAX_FILE_BYTES) {
			throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "O arquivo passa de 10 MB.");
		}
		String name = upload.getOriginalFilename() == null || upload.getOriginalFilename().isBlank()
			? "arquivo" : upload.getOriginalFilename().replaceAll("[\\\\/]", "_");
		if (name.length() > 255) {
			name = name.substring(name.length() - 255);
		}
		InvoiceFile file = new InvoiceFile();
		file.setInvoice(invoice);
		file.setFileName(name);
		file.setContentType(contentType(name, upload.getContentType()));
		file.setSizeBytes(upload.getSize());
		try {
			file.setContent(upload.getBytes());
		} catch (IOException e) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Não foi possível ler o arquivo.");
		}
		InvoiceFile saved = files.save(file);
		return new FilePayload(saved.getId(), saved.getFileName(), saved.getContentType(), saved.getSizeBytes(),
			saved.getUploadedAt());
	}

	@Transactional(readOnly = true)
	public InvoiceFile file(Long invoiceId, Long fileId) {
		InvoiceFile file = files.findById(fileId)
			.filter(f -> f.getInvoice().getId().equals(invoiceId))
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Arquivo não encontrado."));
		file.getContent();
		return file;
	}

	@Transactional
	public void deleteFile(Long invoiceId, Long fileId) {
		files.delete(file(invoiceId, fileId));
	}

	// ---- client invoices ------------------------------------------------------------------

	/** Requests whose status says a nota fiscal is pending and that have no issued invoice yet. */
	@Transactional(readOnly = true)
	public List<ClientPending> clientPending() {
		Map<String, RequestStatus> nfPending = statuses.findAllByOrderBySortOrderAscIdAsc().stream()
			.filter(s -> s.getKind() == StatusKind.NF_PENDING)
			.collect(Collectors.toMap(RequestStatus::getCode, s -> s, (a, b) -> a, LinkedHashMap::new));
		Set<Long> withInvoice = new HashSet<>(invoices.requestIdsWithClientInvoice());
		return requests.findAll().stream()
			.filter(r -> nfPending.containsKey(r.getStatus()) && !withInvoice.contains(r.getId()))
			.sorted(Comparator.comparing(TransportRequest::getServiceDate, Comparator.nullsFirst(Comparator.naturalOrder()))
				.reversed())
			.map(r -> new ClientPending(r.getId(), r.getServiceDate(), r.getDescription(), r.getRequester(), r.getAmount(),
				r.getStatus(), nfPending.get(r.getStatus()).getLabel()))
			.toList();
	}

	/** Records the invoice issued for a request and, optionally, moves the request to another status. */
	@Transactional
	public Long issueForRequest(ClientIssue issue) {
		if (issue.requestId() == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe a solicitação.");
		}
		TransportRequest request = requests.findById(issue.requestId())
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Solicitação não encontrada."));
		if (invoices.requestIdsWithClientInvoice().contains(request.getId())) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Esta solicitação já tem nota registrada.");
		}
		Invoice invoice = new Invoice();
		invoice.setDirection(Invoice.Direction.TO_CLIENT);
		invoice.setStatus(Invoice.Status.ISSUED);
		invoice.setTransportRequest(request);
		invoice.setPerson(request.getRequesterPerson());
		invoice.setPersonName(request.getRequester());
		invoice.setAmount(issue.amount() != null ? issue.amount() : request.getAmount());
		invoice.setNumber(blankToNull(issue.number(), 64));
		invoice.setIssuedOn(issue.issuedOn() != null ? issue.issuedOn() : LocalDate.now(zone));
		invoice.setNotes(blankToNull(issue.notes(), 1000));
		invoices.save(invoice);

		if (issue.newStatus() != null && !issue.newStatus().isBlank()) {
			RequestStatus status = statuses.findByCode(issue.newStatus())
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Status inválido."));
			request.setStatus(status.getCode());
		}
		return invoice.getId();
	}

	// ---- helpers --------------------------------------------------------------------------

	private Invoice get(Long id) {
		return invoices.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Nota não encontrada."));
	}

	private static Invoice.Status parseStatus(String value) {
		try {
			return Invoice.Status.valueOf(value.trim().toUpperCase(Locale.ROOT));
		} catch (IllegalArgumentException e) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Situação inválida.");
		}
	}

	private static String blankToNull(String value, int max) {
		if (value == null || value.isBlank()) {
			return null;
		}
		String trimmed = value.trim();
		return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
	}

	private static String contentType(String name, String given) {
		String lower = name.toLowerCase(Locale.ROOT);
		if (lower.endsWith(".pdf")) {
			return "application/pdf";
		}
		if (lower.endsWith(".xml")) {
			return "application/xml";
		}
		return given == null || given.isBlank() ? "application/octet-stream" : given;
	}
}
