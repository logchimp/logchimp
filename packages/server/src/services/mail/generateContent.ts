import _ from "lodash";
import path from "path";
import { htmlToText } from "html-to-text";

import logger from "../../utils/logger";
import { isHexColorWithoutHash, readFile } from "../../helpers";
import { LOGCHIMP_FALLBACK_BRAND_COLOR } from "../../constants";

export interface BaseEmailData {
  readonly siteTitle: string;
  readonly siteLogo: string;
  readonly recipientEmail: string;
  readonly url: string;
  readonly domain: string;
  readonly brandColor: string;
  readonly fullYear?: number;
}

export async function generateContent<T extends object>(
  templateName: string,
  options: T & BaseEmailData,
) {
  const mailTemplateFilePath = path.resolve(
    __dirname,
    "templates",
    `${templateName}.html`,
  );

  let fileContent: string | Error;
  try {
    fileContent = await readFile(mailTemplateFilePath);
  } catch (error) {
    logger.error({
      message: error,
    });
    return;
  }

  if (typeof fileContent !== "string") {
    throw new Error(`file content empty [file path: ${mailTemplateFilePath}]`);
  }

  const brandColor =
    typeof options.brandColor === "string"
      ? options.brandColor.replace(/^#/, "")
      : undefined;

  const processedOptions = {
    ...options,
    brandColor: isHexColorWithoutHash(brandColor)
      ? `#${brandColor}`
      : LOGCHIMP_FALLBACK_BRAND_COLOR,
    fullYear: options.fullYear || new Date().getFullYear(),
  } as T;

  _.templateSettings.interpolate = /\[\[([\s\S]+?)\]\]/g;
  const compiled = _.template(fileContent);
  const htmlMail = compiled(processedOptions);

  const textMail = htmlToText(htmlMail);

  return {
    html: htmlMail,
    text: textMail,
  };
}
