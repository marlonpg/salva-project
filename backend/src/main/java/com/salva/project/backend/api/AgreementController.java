package com.salva.project.backend.api;

import java.text.Normalizer;
import java.time.LocalDate;
import java.util.Map;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Termos (authorization terms) as PDF. Requires AGREEMENTS_GENERATE (enforced in AuthInterceptor). */
@RestController
@RequestMapping("/api/agreements")
public class AgreementController {

	private final AgreementService service;

	public AgreementController(AgreementService service) {
		this.service = service;
	}

	@GetMapping("/status")
	public AgreementService.Status status() {
		return service.status();
	}

	public record PdfRequest(Map<String, String> fields, String imageConsent) {
	}

	@PostMapping("/pdf")
	public ResponseEntity<byte[]> pdf(@RequestBody PdfRequest request) {
		byte[] pdf = service.pdf(request.fields(), request.imageConsent());
		String patient = request.fields() == null ? null : request.fields().get("paciente");
		return ResponseEntity.ok()
			.contentType(MediaType.APPLICATION_PDF)
			.header(HttpHeaders.CONTENT_DISPOSITION,
				ContentDisposition.inline().filename(fileName(patient)).build().toString())
			.body(pdf);
	}

	/** termo-rex-2026-12-06.pdf (ASCII only, safe in any browser/OS). */
	static String fileName(String patient) {
		String slug = patient == null ? "" : Normalizer.normalize(patient, Normalizer.Form.NFD)
			.replaceAll("\\p{M}", "").toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
		if (slug.length() > 40) {
			slug = slug.substring(0, 40);
		}
		return "termo-" + (slug.isEmpty() ? "" : slug + "-") + LocalDate.now() + ".pdf";
	}
}
