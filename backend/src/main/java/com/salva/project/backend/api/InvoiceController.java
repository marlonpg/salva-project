package com.salva.project.backend.api;

import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.domain.Invoice;
import com.salva.project.backend.domain.InvoiceFile;

/** Notas fiscais. Requires INVOICES_MANAGE (enforced in AuthInterceptor). */
@RestController
@RequestMapping("/api/invoices")
public class InvoiceController {

	private final InvoiceService service;

	public InvoiceController(InvoiceService service) {
		this.service = service;
	}

	@GetMapping
	public List<InvoiceService.InvoicePayload> list(@RequestParam(defaultValue = "FROM_TEAM") String direction) {
		try {
			return service.list(Invoice.Direction.valueOf(direction.toUpperCase(Locale.ROOT)));
		} catch (IllegalArgumentException e) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tipo de nota inválido.");
		}
	}

	/** {"month": "2026-11"} */
	@PostMapping("/prepare")
	public InvoiceService.PrepareResult prepare(@RequestBody Map<String, String> body) {
		try {
			return service.prepare(YearMonth.parse(body.getOrDefault("month", "")));
		} catch (DateTimeParseException e) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mês inválido.");
		}
	}

	@PutMapping("/{id}")
	public ResponseEntity<Void> update(@PathVariable Long id, @RequestBody InvoiceService.InvoiceUpdate update) {
		service.update(id, update);
		return ResponseEntity.noContent().build();
	}

	@DeleteMapping("/{id}")
	public ResponseEntity<Void> delete(@PathVariable Long id) {
		service.delete(id);
		return ResponseEntity.noContent().build();
	}

	@PostMapping(path = "/{id}/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ResponseEntity<InvoiceService.FilePayload> addFile(@PathVariable Long id, @RequestPart("file") MultipartFile file) {
		return ResponseEntity.status(HttpStatus.CREATED).body(service.addFile(id, file));
	}

	@GetMapping("/{id}/files/{fileId}")
	public ResponseEntity<byte[]> file(@PathVariable Long id, @PathVariable Long fileId) {
		InvoiceFile file = service.file(id, fileId);
		return ResponseEntity.ok()
			.contentType(MediaType.parseMediaType(file.getContentType()))
			.header(HttpHeaders.CONTENT_DISPOSITION,
				ContentDisposition.attachment().filename(file.getFileName(), java.nio.charset.StandardCharsets.UTF_8)
					.build().toString())
			.header("X-Content-Type-Options", "nosniff")
			.body(file.getContent());
	}

	@DeleteMapping("/{id}/files/{fileId}")
	public ResponseEntity<Void> deleteFile(@PathVariable Long id, @PathVariable Long fileId) {
		service.deleteFile(id, fileId);
		return ResponseEntity.noContent().build();
	}

	@GetMapping("/client-pending")
	public List<InvoiceService.ClientPending> clientPending() {
		return service.clientPending();
	}

	@PostMapping("/client")
	public ResponseEntity<Map<String, Long>> issueForRequest(@RequestBody InvoiceService.ClientIssue issue) {
		return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", service.issueForRequest(issue)));
	}
}
