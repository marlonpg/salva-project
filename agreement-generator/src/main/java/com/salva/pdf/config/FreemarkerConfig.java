package com.salva.pdf.config;

import freemarker.core.XHTMLOutputFormat;
import freemarker.template.Configuration;
import org.springframework.context.annotation.Bean;
import org.springframework.stereotype.Component;

@Component
public class FreemarkerConfig {

    @Bean
    public Configuration freemarkerConfiguration() {
        Configuration config = new Configuration(Configuration.VERSION_2_3_32);
        config.setClassForTemplateLoading(this.getClass(), "/templates");
        config.setDefaultEncoding("UTF-8");
        // escape values (& < > " ') so names like "Ana & João" cannot break the XHTML the PDF is made from
        config.setOutputFormat(XHTMLOutputFormat.INSTANCE);
        config.setAutoEscapingPolicy(Configuration.ENABLE_IF_DEFAULT_AUTO_ESCAPING_POLICY);
        return config;
    }
}
